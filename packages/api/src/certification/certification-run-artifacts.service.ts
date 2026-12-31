import {
  CERT_ARTIFACT_MESSAGES,
  CERT_FORMER_USER_NAME,
  CERT_MODEL,
  CERT_RUN_ARTIFACT_KIND,
  CERT_RUN_ARTIFACT_STATUS,
  CERT_RUN_EVENT,
  CERT_RUN_STATUS,
  CertificationRunArtifactDto,
  CertificationRunArtifactsDto,
  CertRunArtifactKind,
  CertRunEvent,
  isRunEditable,
  listAssessments,
  ParsedTable,
  ParsedWorkbook,
  sameName,
  SampleDataRemovalData,
  toCertificationRunArtifactsDto,
} from '@edanalytics/models';
import {
  CertificationRun,
  CertificationRunArtifact,
  CertificationRunEvent,
  User,
} from '@edanalytics/models-server';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import config from 'config';
import { extname } from 'path';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { CustomHttpException } from '../utils';
import { positiveNumber } from './certification.service';
import { readSampleData } from './run-artifacts/read-sample-data';
import { readWorkbook } from './run-artifacts/read-workbook';
import { ReadResult, UploadedArtifact } from './run-artifacts/uploaded-artifact';

const DEFAULT_MAX_FILE_MB = 5;
const FILE_NAME_MAX_LENGTH = 255;
const EDITABLE_STATUSES = Object.values(CERT_RUN_STATUS).filter(isRunEditable);

type ArtifactRun = Pick<
  CertificationRun,
  'certificationRunId' | 'certificationModel' | 'status' | 'catalogVersionId'
>;

type SavedArtifact = Pick<
  CertificationRunArtifact,
  'certificationRunArtifactId' | 'assessmentName' | 'fileName'
>;

type ArtifactUpload = {
  run: ArtifactRun;
  userId: number;
  now: Date;
  kind: CertRunArtifactKind;
  assessmentName: string;
  fileName: string;
  content: Buffer;
  parsedContent: ParsedWorkbook | ParsedTable;
};

export const maxArtifactMb = (): number =>
  positiveNumber(config.CERT_ASSESSMENTS_MAX_FILE_MB, DEFAULT_MAX_FILE_MB);

export const artifactProblems = (problems: string[]): CustomHttpException =>
  new CustomHttpException(
    { type: 'Error', title: "The file wasn't uploaded.", data: { problems } },
    400,
  );

const removalNotConfirmed = (sampleDataToDelete: string[]): CustomHttpException => {
  const data: SampleDataRemovalData = { sampleDataToDelete };
  return new CustomHttpException(
    { type: 'Warning', title: 'Sample data will be deleted.', data },
    409,
  );
};

const assertAssessmentsRun = ({ certificationModel }: ArtifactRun): void => {
  if (certificationModel !== CERT_MODEL.assessments) {
    throw new ConflictException(CERT_ARTIFACT_MESSAGES.notAssessmentsRun);
  }
};

const contentOrRefuse = <T>(result: ReadResult<T>): T => {
  if (result.ok === false) throw artifactProblems(result.problems);
  return result.content;
};

const fitFileName = (fileName: string): string => {
  if (fileName.length <= FILE_NAME_MAX_LENGTH) return fileName;
  const extension = extname(fileName);
  const stem = fileName
    .slice(0, FILE_NAME_MAX_LENGTH - extension.length)
    .replace(/[\uD800-\uDBFF]$/, '');
  return stem + extension;
};

const detailOf = (kind: CertRunArtifactKind, assessmentName: string, fileName: string): string =>
  kind === CERT_RUN_ARTIFACT_KIND.MAPPING_WORKBOOK
    ? `mapping workbook (${fileName})`
    : `sample data, ${assessmentName} (${fileName})`;

const toEntry = (
  kind: CertRunArtifactKind,
  assessmentName: string | null,
  artifact: (CertificationRunArtifact & { uploadedBy?: User | null }) | undefined,
): CertificationRunArtifactDto => ({
  kind,
  assessmentName,
  status: artifact ? CERT_RUN_ARTIFACT_STATUS.PENDING_VALIDATION : CERT_RUN_ARTIFACT_STATUS.MISSING,
  artifactId: artifact?.certificationRunArtifactId ?? null,
  fileName: artifact?.fileName ?? null,
  uploadedByName: artifact ? (artifact.uploadedBy?.displayName ?? CERT_FORMER_USER_NAME) : null,
  uploadedAt: artifact?.uploadedAt.toISOString() ?? null,
});

@Injectable()
export class CertificationRunArtifactsService {
  constructor(
    @InjectRepository(CertificationRunArtifact)
    private readonly artifactRepository: Repository<CertificationRunArtifact>,
    private readonly dataSource: DataSource,
  ) {}

  async list(certificationRunId: number): Promise<CertificationRunArtifactsDto> {
    const artifacts = (await this.artifactRepository
      .createQueryBuilder('artifact')
      .leftJoinAndMapOne('artifact.uploadedBy', User, 'user', 'user.id = artifact.uploadedById')
      .where('artifact.certificationRunId = :runId', { runId: certificationRunId })
      .getMany()) as (CertificationRunArtifact & { uploadedBy?: User | null })[];
    const workbook = artifacts.find(({ kind }) => kind === CERT_RUN_ARTIFACT_KIND.MAPPING_WORKBOOK);
    const samples = artifacts.filter(({ kind }) => kind === CERT_RUN_ARTIFACT_KIND.SAMPLE_DATA);
    const assessments = workbook
      ? await this.savedAssessments(this.artifactRepository, certificationRunId)
      : [];

    return toCertificationRunArtifactsDto({
      maxFileMb: maxArtifactMb(),
      artifacts: [
        toEntry(CERT_RUN_ARTIFACT_KIND.MAPPING_WORKBOOK, null, workbook),
        ...assessments.map((name) =>
          toEntry(
            CERT_RUN_ARTIFACT_KIND.SAMPLE_DATA,
            name,
            samples.find((sample) => sameName(sample.assessmentName, name)),
          ),
        ),
      ],
    });
  }

  async saveMappingWorkbook(
    run: ArtifactRun,
    file: UploadedArtifact,
    confirmedRemovals: string[],
    userId: number,
  ): Promise<CertificationRunArtifactsDto> {
    assertAssessmentsRun(run);
    const parsedContent = contentOrRefuse(await readWorkbook(file));
    const assessments = listAssessments(parsedContent);
    const { certificationRunId } = run;

    await this.inLockedRun(certificationRunId, async (em, now) => {
      const artifacts = em.getRepository(CertificationRunArtifact);
      const saved = await artifacts.find({
        where: { certificationRunId },
        select: {
          certificationRunArtifactId: true,
          kind: true,
          assessmentName: true,
          fileName: true,
        },
      });
      const workbook = saved.find(({ kind }) => kind === CERT_RUN_ARTIFACT_KIND.MAPPING_WORKBOOK);
      const samples = saved.filter(({ kind }) => kind === CERT_RUN_ARTIFACT_KIND.SAMPLE_DATA);
      const newName = ({ assessmentName }: SavedArtifact) =>
        assessments.find((name) => sameName(name, assessmentName));

      const dropped = samples
        .filter((sample) => newName(sample) === undefined)
        .sort((a, b) => a.assessmentName.localeCompare(b.assessmentName));
      const unconfirmed = dropped.some(
        ({ assessmentName }) => !confirmedRemovals.some((name) => sameName(name, assessmentName)),
      );
      if (unconfirmed) throw removalNotConfirmed(dropped.map((sample) => sample.assessmentName));

      for (const { certificationRunArtifactId, assessmentName, fileName } of dropped) {
        await artifacts.delete({ certificationRunArtifactId });
        await this.recordEvent(em, {
          run,
          userId,
          now,
          event: CERT_RUN_EVENT.ARTIFACT_REMOVED,
          detail: detailOf(CERT_RUN_ARTIFACT_KIND.SAMPLE_DATA, assessmentName, fileName),
        });
      }
      for (const sample of samples) {
        const assessmentName = newName(sample);
        if (assessmentName !== undefined && assessmentName !== sample.assessmentName) {
          const { certificationRunArtifactId } = sample;
          await artifacts.update({ certificationRunArtifactId }, { assessmentName });
        }
      }

      await this.saveArtifact(em, workbook, {
        run,
        userId,
        now,
        kind: CERT_RUN_ARTIFACT_KIND.MAPPING_WORKBOOK,
        assessmentName: '',
        fileName: fitFileName(file.fileName),
        content: file.content,
        parsedContent,
      });
    });
    return this.list(certificationRunId);
  }

  async saveSampleData(
    run: ArtifactRun,
    file: UploadedArtifact,
    assessmentName: string,
    userId: number,
  ): Promise<CertificationRunArtifactsDto> {
    assertAssessmentsRun(run);
    const parsedContent = contentOrRefuse(readSampleData(file));
    const { certificationRunId } = run;

    await this.inLockedRun(certificationRunId, async (em, now) => {
      const artifacts = em.getRepository(CertificationRunArtifact);
      const listedName = (await this.savedAssessments(artifacts, certificationRunId)).find((name) =>
        sameName(name, assessmentName),
      );
      if (listedName === undefined) {
        throw new ConflictException(CERT_ARTIFACT_MESSAGES.assessmentNotListed);
      }
      const samples = await artifacts.find({
        where: { certificationRunId, kind: CERT_RUN_ARTIFACT_KIND.SAMPLE_DATA },
        select: { certificationRunArtifactId: true, assessmentName: true },
      });

      await this.saveArtifact(
        em,
        samples.find((sample) => sameName(sample.assessmentName, listedName)),
        {
          run,
          userId,
          now,
          kind: CERT_RUN_ARTIFACT_KIND.SAMPLE_DATA,
          assessmentName: listedName,
          fileName: fitFileName(file.fileName),
          content: file.content,
          parsedContent,
        },
      );
    });
    return this.list(certificationRunId);
  }

  async findFile(
    certificationRunId: number,
    artifactId: number,
  ): Promise<Pick<CertificationRunArtifact, 'kind' | 'fileName' | 'content'>> {
    const artifact = await this.artifactRepository.findOne({
      where: { certificationRunId, certificationRunArtifactId: artifactId },
      select: { certificationRunArtifactId: true, kind: true, fileName: true, content: true },
    });
    if (!artifact) throw new NotFoundException();
    const { kind, fileName, content } = artifact;
    return { kind, fileName, content };
  }

  private async savedAssessments(
    artifacts: Repository<CertificationRunArtifact>,
    certificationRunId: number,
  ): Promise<string[]> {
    const workbook = await artifacts.findOne({
      where: { certificationRunId, kind: CERT_RUN_ARTIFACT_KIND.MAPPING_WORKBOOK },
      select: { certificationRunArtifactId: true, parsedContent: true },
    });
    return workbook ? listAssessments(workbook.parsedContent as ParsedWorkbook) : [];
  }

  /** The status update locks the run row, so reads made by `work` can't go stale before it commits. */
  private inLockedRun(
    certificationRunId: number,
    work: (em: EntityManager, now: Date) => Promise<void>,
  ): Promise<void> {
    return this.dataSource.transaction(async (em) => {
      const now = new Date();
      const locked = await em
        .getRepository(CertificationRun)
        .update({ certificationRunId, status: In(EDITABLE_STATUSES) }, { updatedAt: now });
      if (locked.affected !== 1) {
        throw new ConflictException(CERT_ARTIFACT_MESSAGES.notEditable);
      }
      await work(em, now);
    });
  }

  private async saveArtifact(
    em: EntityManager,
    existing: Pick<CertificationRunArtifact, 'certificationRunArtifactId'> | undefined,
    { run, userId, now, ...file }: ArtifactUpload,
  ): Promise<void> {
    const artifacts = em.getRepository(CertificationRunArtifact);
    const values = { ...file, uploadedById: userId, uploadedAt: now };
    if (existing) {
      const { certificationRunArtifactId } = existing;
      await artifacts.update({ certificationRunArtifactId }, values);
    } else {
      await artifacts.insert({ certificationRunId: run.certificationRunId, ...values });
    }
    await this.recordEvent(em, {
      run,
      userId,
      now,
      event: existing ? CERT_RUN_EVENT.ARTIFACT_REPLACED : CERT_RUN_EVENT.ARTIFACT_UPLOADED,
      detail: detailOf(file.kind, file.assessmentName, file.fileName),
    });
  }

  private async recordEvent(
    em: EntityManager,
    {
      run,
      userId,
      now,
      event,
      detail,
    }: { run: ArtifactRun; userId: number; now: Date; event: CertRunEvent; detail: string },
  ): Promise<void> {
    await em.getRepository(CertificationRunEvent).insert({
      certificationRunId: run.certificationRunId,
      event,
      fromStatus: run.status,
      toStatus: run.status,
      catalogVersionId: run.catalogVersionId,
      userId,
      certificationRunCommentId: null,
      detail,
      createdAt: now,
    });
  }
}
