import {
  CERT_ARTIFACT_MESSAGES,
  CERT_RUN_ARTIFACT_KIND,
  CertRunArtifactKind,
  GetSessionDataDto,
  Ids,
} from '@edanalytics/models';
import { EdfiTenant } from '@edanalytics/models-server';
import {
  Body,
  CallHandler,
  Controller,
  ExecutionContext,
  Get,
  Injectable,
  NestInterceptor,
  Param,
  ParseIntPipe,
  PayloadTooLargeException,
  Put,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor, MulterModuleOptions } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { Expose, Transform } from 'class-transformer';
import { IsNotEmpty, IsString } from 'class-validator';
import { Response } from 'express';
import { catchError, throwError } from 'rxjs';
import {
  ReqEdfiTenant,
  SbEnvironmentEdfiTenantInterceptor,
} from '../app/sb-environment-edfi-tenant.interceptor';
import { Authorize } from '../auth/authorization';
import { InjectFilter } from '../auth/helpers/inject-filter';
import { ReqUser } from '../auth/helpers/user.decorator';
import {
  CERT_READ,
  CERT_RUN,
  CERT_TENANT_PATH,
  CERT_TENANT_SUBJECT,
} from './certification-authorization';
import {
  artifactProblems,
  CertificationRunArtifactsService,
  maxArtifactMb,
} from './certification-run-artifacts.service';
import { CertificationRunsService } from './certification-runs.service';
import { CertificationSupportInterceptor } from './certification-support.interceptor';
import { UploadedArtifact } from './run-artifacts/uploaded-artifact';

const BYTES_PER_MB = 1024 * 1024;
// Above any assessment name in UTF-8; the library's default would let text fields fill memory.
const MAX_FIELD_BYTES = 4096;

const CONTENT_TYPES: Record<CertRunArtifactKind, string> = {
  [CERT_RUN_ARTIFACT_KIND.MAPPING_WORKBOOK]:
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  [CERT_RUN_ARTIFACT_KIND.SAMPLE_DATA]: 'text/csv',
};

export const artifactUploadOptions = (): MulterModuleOptions => ({
  // Without it, the upload library reads file names as Latin-1.
  defParamCharset: 'utf8',
  limits: {
    fileSize: Math.floor(maxArtifactMb() * BYTES_PER_MB),
    fieldSize: MAX_FIELD_BYTES,
  },
});

@Injectable()
class UploadTooLargeInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler) {
    return next
      .handle()
      .pipe(
        catchError((error) =>
          throwError(() =>
            error instanceof PayloadTooLargeException
              ? artifactProblems([CERT_ARTIFACT_MESSAGES.tooBig(maxArtifactMb())])
              : error,
          ),
        ),
      );
  }
}

class MappingWorkbookBody {
  @Expose()
  @Transform(({ value }) => (value === undefined ? [] : [value].flat()))
  @IsString({ each: true })
  confirmedRemovals: string[] = [];
}

class SampleDataBody {
  @Expose()
  @IsString()
  @IsNotEmpty()
  assessmentName: string;
}

type MultipartFile = { originalname: string; buffer: Buffer };

const requireFile = (file: MultipartFile | undefined): UploadedArtifact => {
  if (!file) throw artifactProblems([CERT_ARTIFACT_MESSAGES.noFile]);
  return { fileName: file.originalname, content: file.buffer };
};

// `res.attachment` leaves out `filename*` for Latin-1 names, and browsers then guess their encoding.
const attachmentOf = (fileName: string): string => {
  const ascii = fileName.replace(/[^\x20-\x7e]|["\\]/g, '?');
  const encoded = encodeURIComponent(fileName).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
};

/** The files of one Assessments run. A run of another team, tenant or data store is a 404. */
@ApiTags('Certification')
@UseInterceptors(SbEnvironmentEdfiTenantInterceptor, CertificationSupportInterceptor)
@Controller(`${CERT_TENANT_PATH}/runs/:runId/artifacts`)
export class CertificationRunArtifactsController {
  constructor(
    private readonly artifactsService: CertificationRunArtifactsService,
    private readonly runsService: CertificationRunsService,
  ) {}

  private findRun(teamId: number, edfiTenant: EdfiTenant, runId: number, validOdsIds: Ids) {
    return this.runsService.findTeamRun({
      runId,
      teamId,
      edfiTenantId: edfiTenant.id,
      validOdsIds: () => validOdsIds,
    });
  }

  @Get()
  @Authorize({ privilege: CERT_READ, subject: CERT_TENANT_SUBJECT })
  async list(
    @Param('teamId', new ParseIntPipe()) teamId: number,
    @ReqEdfiTenant() edfiTenant: EdfiTenant,
    @Param('runId', new ParseIntPipe()) runId: number,
    @InjectFilter(CERT_READ) validOdsIds: Ids,
  ) {
    const { certificationRunId } = await this.findRun(teamId, edfiTenant, runId, validOdsIds);
    return this.artifactsService.list(certificationRunId);
  }

  @Put('mapping-workbook')
  @Authorize({ privilege: CERT_RUN, subject: CERT_TENANT_SUBJECT })
  @UseInterceptors(UploadTooLargeInterceptor, FileInterceptor('file'))
  async saveMappingWorkbook(
    @Param('teamId', new ParseIntPipe()) teamId: number,
    @ReqEdfiTenant() edfiTenant: EdfiTenant,
    @Param('runId', new ParseIntPipe()) runId: number,
    @InjectFilter(CERT_RUN) validOdsIds: Ids,
    @UploadedFile() file: MultipartFile | undefined,
    @Body() { confirmedRemovals }: MappingWorkbookBody,
    @ReqUser() session: GetSessionDataDto,
  ) {
    const certificationRun = await this.findRun(teamId, edfiTenant, runId, validOdsIds);
    return this.artifactsService.saveMappingWorkbook(
      certificationRun,
      requireFile(file),
      confirmedRemovals,
      session.id,
    );
  }

  @Put('sample-data')
  @Authorize({ privilege: CERT_RUN, subject: CERT_TENANT_SUBJECT })
  @UseInterceptors(UploadTooLargeInterceptor, FileInterceptor('file'))
  async saveSampleData(
    @Param('teamId', new ParseIntPipe()) teamId: number,
    @ReqEdfiTenant() edfiTenant: EdfiTenant,
    @Param('runId', new ParseIntPipe()) runId: number,
    @InjectFilter(CERT_RUN) validOdsIds: Ids,
    @UploadedFile() file: MultipartFile | undefined,
    @Body() { assessmentName }: SampleDataBody,
    @ReqUser() session: GetSessionDataDto,
  ) {
    const certificationRun = await this.findRun(teamId, edfiTenant, runId, validOdsIds);
    return this.artifactsService.saveSampleData(
      certificationRun,
      requireFile(file),
      assessmentName,
      session.id,
    );
  }

  @Get(':artifactId/file')
  @Authorize({ privilege: CERT_READ, subject: CERT_TENANT_SUBJECT })
  async download(
    @Param('teamId', new ParseIntPipe()) teamId: number,
    @ReqEdfiTenant() edfiTenant: EdfiTenant,
    @Param('runId', new ParseIntPipe()) runId: number,
    @Param('artifactId', new ParseIntPipe()) artifactId: number,
    @InjectFilter(CERT_READ) validOdsIds: Ids,
    @Res() res: Response,
  ) {
    const { certificationRunId } = await this.findRun(teamId, edfiTenant, runId, validOdsIds);
    const { kind, fileName, content } = await this.artifactsService.findFile(
      certificationRunId,
      artifactId,
    );
    // `res.set` would add a charset, and a sample file may be Windows-1252.
    res.setHeader('Content-Type', CONTENT_TYPES[kind]);
    res.setHeader('Content-Disposition', attachmentOf(fileName));
    res.setHeader('Cache-Control', 'no-store');
    res.send(content);
  }
}
