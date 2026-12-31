import 'reflect-metadata';
import {
  CERT_ARTIFACT_MESSAGES,
  CERT_MODEL,
  CERT_RUN_ARTIFACT_KIND,
  CERT_RUN_EVENT,
  CERT_RUN_STATUS,
  CertRunArtifactKind,
  CertRunStatus,
  isRunEditable,
} from '@edanalytics/models';
import {
  CertificationRun,
  CertificationRunArtifact,
  CertificationRunEvent,
  User,
} from '@edanalytics/models-server';
import { ConflictException, NotFoundException } from '@nestjs/common';
import config from 'config';
import { strToU8, zipSync } from 'fflate';
import { FindOperator } from 'typeorm';
import { CustomHttpException } from '../utils';
import {
  artifactProblems,
  CertificationRunArtifactsService,
  maxArtifactMb,
} from './certification-run-artifacts.service';

const RELATIONSHIPS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

const toSheetXml = (rows: string[][]): string => {
  const rowsXml = rows.map((cells, row) => {
    const cellsXml = cells.map(
      (cell, column) =>
        `<c r="${String.fromCharCode(65 + column)}${row + 1}" t="inlineStr"><is><t>${cell}</t></is></c>`,
    );
    return `<row r="${row + 1}">${cellsXml.join('')}</row>`;
  });
  return `<worksheet><sheetData>${rowsXml.join('')}</sheetData></worksheet>`;
};

const buildWorkbook = (assessments: string[]): Buffer => {
  const sheets: Record<string, string[][]> = {
    Assessments: [['Assessment Type'], ...assessments.map((name) => [name])],
    ElementDefinitions: [
      ['Assessment Type', 'Element', 'Data Type', 'Ed-Fi ODS/API Element Complete Name'],
    ],
  };
  const names = Object.keys(sheets);
  const sheetTags = names.map(
    (name, i) => `<sheet name="${name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
  );
  const relationshipTags = names.map(
    (_, i) =>
      `<Relationship Id="rId${i + 1}" Type="${RELATIONSHIPS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
  );
  const files: Record<string, Uint8Array> = {
    'xl/workbook.xml': strToU8(
      `<workbook xmlns:r="${RELATIONSHIPS}"><sheets>${sheetTags.join('')}</sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `<Relationships>${relationshipTags.join('')}</Relationships>`,
    ),
  };
  names.forEach((name, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(toSheetXml(sheets[name]));
  });
  return Buffer.from(zipSync(files));
};

const workbookFile = (assessments: string[], fileName = 'iready-mapping.xlsx') => ({
  fileName,
  content: buildWorkbook(assessments),
});
const sampleFile = (fileName = 'iready-ela.csv', text = 'Student ID,Score\n1,500\n') => ({
  fileName,
  content: Buffer.from(text),
});

type Row = {
  certificationRunArtifactId: number;
  certificationRunId: number;
  kind: CertRunArtifactKind;
  assessmentName: string;
  fileName: string;
  content: Buffer;
  parsedContent: unknown;
  uploadedById: number | null;
  uploadedAt: Date;
};

const uploadedAt = new Date('2026-12-30T12:00:00.000Z');

const workbookRow = (assessments: string[], overrides: Partial<Row> = {}): Row => ({
  certificationRunArtifactId: 1,
  certificationRunId: 7,
  kind: CERT_RUN_ARTIFACT_KIND.MAPPING_WORKBOOK,
  assessmentName: '',
  fileName: 'old-mapping.xlsx',
  content: Buffer.from('workbook bytes'),
  parsedContent: {
    Assessments: { columns: ['Assessment Type'], rows: assessments.map((name) => [name]) },
  },
  uploadedById: 42,
  uploadedAt,
  ...overrides,
});

const sampleRow = (id: number, assessmentName: string, overrides: Partial<Row> = {}): Row => ({
  certificationRunArtifactId: id,
  certificationRunId: 7,
  kind: CERT_RUN_ARTIFACT_KIND.SAMPLE_DATA,
  assessmentName,
  fileName: `${assessmentName.toLowerCase()}.csv`,
  content: Buffer.from(`${assessmentName} bytes`),
  parsedContent: { columns: ['Score'], rows: [['1']] },
  uploadedById: 42,
  uploadedAt,
  ...overrides,
});

const users: Record<number, object> = { 42: { id: 42, displayName: 'Vendor User' } };

const run = (status: CertRunStatus = CERT_RUN_STATUS.DRAFT) => ({
  certificationRunId: 7,
  certificationModel: CERT_MODEL.assessments,
  status,
  catalogVersionId: null,
});

const matches = (row: Row, where: Partial<Row>) =>
  Object.entries(where).every(([key, value]) => {
    const actual = row[key as keyof Row];
    return value instanceof FindOperator
      ? (value.value as unknown[]).includes(actual)
      : actual === value;
  });

describe('CertificationRunArtifactsService', () => {
  let rows: Row[];
  let storedStatus: CertRunStatus;
  let steps: string[];
  let runUpdate: jest.Mock;
  let eventInsert: jest.Mock;
  let txArtifacts: Record<'find' | 'findOne' | 'insert' | 'update' | 'delete', jest.Mock>;
  let artifactRepository: { findOne: jest.Mock; createQueryBuilder: jest.Mock };
  let dataSource: { transaction: jest.Mock };
  let service: CertificationRunArtifactsService;

  const findOne = async ({ where }: { where: Partial<Row> }) =>
    rows.find((row) => matches(row, where)) ?? null;

  const saveWorkbook = (assessments: string[], confirmed: string[] = [], status?: CertRunStatus) =>
    service.saveMappingWorkbook(run(status), workbookFile(assessments), confirmed, 42);
  const saveSample = (assessmentName: string, file = sampleFile()) =>
    service.saveSampleData(run(), file, assessmentName, 42);

  const events = () => eventInsert.mock.calls.map(([entry]) => entry);
  const writes = () => [
    ...txArtifacts.insert.mock.calls,
    ...txArtifacts.update.mock.calls,
    ...txArtifacts.delete.mock.calls,
    ...eventInsert.mock.calls,
  ];
  const rejection = async (promise: Promise<unknown>): Promise<CustomHttpException> => {
    try {
      await promise;
    } catch (error) {
      return error as CustomHttpException;
    }
    throw new Error('Expected a rejection');
  };

  beforeEach(() => {
    rows = [];
    storedStatus = CERT_RUN_STATUS.DRAFT;
    steps = [];
    runUpdate = jest.fn(async (where: { status: FindOperator<CertRunStatus> }) => {
      steps.push('lock');
      const allowed = where.status.value as unknown as CertRunStatus[];
      return { affected: allowed.includes(storedStatus) ? 1 : 0 };
    });
    eventInsert = jest.fn().mockResolvedValue({});
    txArtifacts = {
      find: jest.fn(async ({ where }) => {
        steps.push('read');
        return rows.filter((row) => matches(row, where)).map((row) => ({ ...row }));
      }),
      findOne: jest.fn(async (options) => {
        steps.push('read');
        return findOne(options);
      }),
      insert: jest.fn(async (value) => {
        steps.push('write');
        rows.push({ certificationRunArtifactId: 100 + rows.length, ...value });
      }),
      update: jest.fn(async (where, value) => {
        steps.push('write');
        rows.filter((row) => matches(row, where)).forEach((row) => Object.assign(row, value));
      }),
      delete: jest.fn(async (where) => {
        steps.push('write');
        rows = rows.filter((row) => !matches(row, where));
      }),
    };
    const em = {
      getRepository: (entity: unknown) =>
        entity === CertificationRun
          ? { update: runUpdate }
          : entity === CertificationRunArtifact
            ? txArtifacts
            : entity === CertificationRunEvent
              ? { insert: eventInsert }
              : undefined,
    };
    dataSource = { transaction: jest.fn(async (work) => work(em)) };
    let listedRunId: number;
    const builder = {
      leftJoinAndMapOne: jest.fn(() => builder),
      where: jest.fn((_condition: string, params: { runId: number }) => {
        listedRunId = params.runId;
        return builder;
      }),
      getMany: jest.fn(async () => {
        steps.push('list');
        return rows
          .filter((row) => row.certificationRunId === listedRunId)
          .map(({ content: _content, parsedContent: _parsed, ...row }) => ({
            ...row,
            uploadedBy: users[row.uploadedById as number] ?? null,
          }));
      }),
    };
    artifactRepository = {
      findOne: jest.fn(async (options) => {
        steps.push('outside');
        return findOne(options);
      }),
      createQueryBuilder: jest.fn(() => builder),
    };
    service = new CertificationRunArtifactsService(
      artifactRepository as never,
      dataSource as never,
    );
  });

  describe('maxArtifactMb', () => {
    const configured = config.CERT_ASSESSMENTS_MAX_FILE_MB;
    afterEach(() => {
      config.CERT_ASSESSMENTS_MAX_FILE_MB = configured;
    });

    it.each([
      [undefined, 5],
      ['12', 12],
      ['0', 5],
      ['lots', 5],
    ])('reads %p as %p', (value, expected) => {
      config.CERT_ASSESSMENTS_MAX_FILE_MB = value as never;
      expect(maxArtifactMb()).toBe(expected);
    });
  });

  it('answers refused files with 400 and the problems', () => {
    const error = artifactProblems(['One.', 'Two.']);
    expect(error.getStatus()).toBe(400);
    expect(error.getResponse()).toEqual({
      type: 'Error',
      title: "The file wasn't uploaded.",
      data: { problems: ['One.', 'Two.'] },
    });
  });

  describe('list', () => {
    const missing = {
      status: 'MISSING',
      artifactId: null,
      fileName: null,
      uploadedByName: null,
      uploadedAt: null,
    };

    it('has one missing entry for the workbook before anything is uploaded', async () => {
      await expect(service.list(7)).resolves.toEqual({
        maxFileMb: 5,
        artifacts: [{ kind: 'MAPPING_WORKBOOK', assessmentName: null, ...missing }],
      });
    });

    it('lists the workbook, then a row per assessment in workbook order', async () => {
      rows = [
        sampleRow(2, 'Math', { uploadedById: 99 }),
        workbookRow(['ELA', 'Math']),
        sampleRow(3, 'Math', { certificationRunId: 8 }),
      ];
      const { artifacts } = await service.list(7);
      expect(artifacts).toEqual([
        {
          kind: 'MAPPING_WORKBOOK',
          assessmentName: null,
          status: 'PENDING_VALIDATION',
          artifactId: 1,
          fileName: 'old-mapping.xlsx',
          uploadedByName: 'Vendor User',
          uploadedAt: '2026-12-30T12:00:00.000Z',
        },
        { kind: 'SAMPLE_DATA', assessmentName: 'ELA', ...missing },
        {
          kind: 'SAMPLE_DATA',
          assessmentName: 'Math',
          status: 'PENDING_VALIDATION',
          artifactId: 2,
          fileName: 'math.csv',
          uploadedByName: 'Former user',
          uploadedAt: '2026-12-30T12:00:00.000Z',
        },
      ]);
    });

    it('loads no file bytes, and the parsed content of the workbook only', async () => {
      rows = [workbookRow(['ELA'])];
      await service.list(7);
      expect(artifactRepository.findOne).toHaveBeenCalledTimes(1);
      expect(artifactRepository.findOne).toHaveBeenCalledWith({
        where: { certificationRunId: 7, kind: 'MAPPING_WORKBOOK' },
        select: { certificationRunArtifactId: true, parsedContent: true },
      });
      const builder = artifactRepository.createQueryBuilder.mock.results[0].value;
      expect(builder.leftJoinAndMapOne).toHaveBeenCalledWith(
        'artifact.uploadedBy',
        User,
        'user',
        'user.id = artifact.uploadedById',
      );
    });
  });

  describe('uploading', () => {
    it('inserts a first file and records the upload', async () => {
      const result = await saveWorkbook(['ELA']);

      expect(rows).toEqual([
        expect.objectContaining({
          certificationRunId: 7,
          kind: 'MAPPING_WORKBOOK',
          assessmentName: '',
          fileName: 'iready-mapping.xlsx',
          uploadedById: 42,
          uploadedAt: expect.any(Date),
          parsedContent: expect.objectContaining({
            Assessments: { columns: ['Assessment Type'], rows: [['ELA']] },
          }),
        }),
      ]);
      expect(events()).toEqual([
        {
          certificationRunId: 7,
          event: CERT_RUN_EVENT.ARTIFACT_UPLOADED,
          fromStatus: 'DRAFT',
          toStatus: 'DRAFT',
          catalogVersionId: null,
          userId: 42,
          certificationRunCommentId: null,
          detail: 'mapping workbook (iready-mapping.xlsx)',
          createdAt: rows[0].uploadedAt,
        },
      ]);
      expect(result.artifacts.map((entry) => entry.status)).toEqual([
        'PENDING_VALIDATION',
        'MISSING',
      ]);
    });

    it('replaces the workbook in the same row', async () => {
      rows = [workbookRow(['ELA'])];
      const file = workbookFile(['ELA']);
      await service.saveMappingWorkbook(run(CERT_RUN_STATUS.CHANGES_REQUESTED), file, [], 43);

      expect(rows).toEqual([
        expect.objectContaining({
          certificationRunArtifactId: 1,
          fileName: 'iready-mapping.xlsx',
          content: file.content,
          uploadedById: 43,
        }),
      ]);
      expect(rows[0].uploadedAt).not.toBe(uploadedAt);
      expect(events()).toEqual([
        expect.objectContaining({
          event: CERT_RUN_EVENT.ARTIFACT_REPLACED,
          fromStatus: 'CHANGES_REQUESTED',
          toStatus: 'CHANGES_REQUESTED',
        }),
      ]);
    });

    it('inserts and then replaces sample data', async () => {
      rows = [workbookRow(['ELA Diagnostic'])];
      const first = await saveSample('ELA Diagnostic');
      const { artifactId } = first.artifacts[1];
      await saveSample('ELA Diagnostic', sampleFile('second.csv'));

      expect(rows).toHaveLength(2);
      expect(rows[1]).toEqual(
        expect.objectContaining({
          certificationRunArtifactId: artifactId,
          fileName: 'second.csv',
          parsedContent: { columns: ['Student ID', 'Score'], rows: [['1', '500']] },
        }),
      );
      expect(events().map(({ event, detail }) => ({ event, detail }))).toEqual([
        {
          event: CERT_RUN_EVENT.ARTIFACT_UPLOADED,
          detail: 'sample data, ELA Diagnostic (iready-ela.csv)',
        },
        {
          event: CERT_RUN_EVENT.ARTIFACT_REPLACED,
          detail: 'sample data, ELA Diagnostic (second.csv)',
        },
      ]);
    });

    it.each([
      ['workbook', () => service.saveMappingWorkbook(run(), sampleFile(), [], 42)],
      ['sample data', () => saveSample('ELA', workbookFile(['ELA']) as never)],
    ])('refuses a bad %s file before opening a transaction', async (_name, save) => {
      const error = await rejection(save());
      expect(error.getStatus()).toBe(400);
      expect(error.getResponse()).toEqual(
        expect.objectContaining({ data: { problems: [expect.any(String)] } }),
      );
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it.each([
      ['workbook', () => saveWorkbook(['ELA'], ['Math'])],
      ['sample data', () => saveSample('ELA')],
    ])(
      'locks the run first, then reads for a %s upload through the transaction',
      async (_name, save) => {
        rows = [workbookRow(['ELA', 'Math']), sampleRow(2, 'ELA'), sampleRow(3, 'Math')];
        await save();

        const beforeList = steps.slice(0, steps.indexOf('list'));
        expect(beforeList[0]).toBe('lock');
        expect(beforeList).toContain('read');
        expect(beforeList).not.toContain('outside');
        expect(beforeList.filter((step) => step === 'lock')).toHaveLength(1);
      },
    );

    it('locks by moving updatedAt on a run that is still editable', async () => {
      await saveWorkbook(['ELA']);
      const [where, value] = runUpdate.mock.calls[0];
      expect(where.certificationRunId).toBe(7);
      expect(where.status.type).toBe('in');
      expect(where.status.value).toEqual(['DRAFT', 'CHANGES_REQUESTED']);
      expect(value).toEqual({ updatedAt: expect.any(Date) });
    });

    it.each(Object.values(CERT_RUN_STATUS).filter((status) => !isRunEditable(status)))(
      'refuses both kinds on a run that is %s',
      async (status) => {
        rows = [workbookRow(['ELA'])];
        storedStatus = status;
        for (const save of [() => saveWorkbook(['ELA']), () => saveSample('ELA')]) {
          await expect(save()).rejects.toThrow(
            new ConflictException(CERT_ARTIFACT_MESSAGES.notEditable),
          );
        }
        expect(steps).toEqual(['lock', 'lock']);
        expect(writes()).toEqual([]);
      },
    );

    it.each([CERT_MODEL.sis, CERT_MODEL.mtss])('refuses a %s run', async (certificationModel) => {
      const other = { ...run(), certificationModel };
      const conflict = new ConflictException(CERT_ARTIFACT_MESSAGES.notAssessmentsRun);
      await expect(
        service.saveMappingWorkbook(other, workbookFile(['ELA']), [], 42),
      ).rejects.toThrow(conflict);
      await expect(service.saveSampleData(other, sampleFile(), 'ELA', 42)).rejects.toThrow(
        conflict,
      );
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it.each([
      ['there is no workbook', [] as Row[]],
      ['the workbook does not list the assessment', [workbookRow(['Math'])]],
    ])('refuses sample data when %s', async (_name, saved) => {
      rows = [...saved];
      await expect(saveSample('ELA')).rejects.toThrow(
        new ConflictException(CERT_ARTIFACT_MESSAGES.assessmentNotListed),
      );
      expect(writes()).toEqual([]);
    });

    it("saves sample data under the workbook's spelling", async () => {
      rows = [workbookRow(['ELA'])];
      await saveSample('ela ');
      expect(rows[1].assessmentName).toBe('ELA');
      expect(events()[0].detail).toBe('sample data, ELA (iready-ela.csv)');
    });

    it("matches a name with a line break as multipart sends it, keeping the workbook's", async () => {
      rows = [workbookRow(['Reading\nGrade 3'])];

      const list = await saveSample('Reading\r\nGrade 3');

      expect(rows[1].assessmentName).toBe('Reading\nGrade 3');
      expect(list.artifacts[1]).toMatchObject({
        assessmentName: 'Reading\nGrade 3',
        status: 'PENDING_VALIDATION',
      });
    });

    it('saves and lists an assessment name with quotes, a slash and accents', async () => {
      const name = 'K-2 "Lectura/Español"';
      rows = [workbookRow([name])];
      const { artifacts } = await saveSample(name);
      expect(rows[1].assessmentName).toBe(name);
      expect(artifacts[1]).toEqual(
        expect.objectContaining({ assessmentName: name, status: 'PENDING_VALIDATION' }),
      );
    });

    it('rejects the whole transaction when the history insert fails', async () => {
      eventInsert.mockRejectedValue(new Error('insert failed'));
      await expect(saveWorkbook(['ELA'])).rejects.toThrow('insert failed');
      await expect(dataSource.transaction.mock.results[0].value).rejects.toThrow('insert failed');
      expect(artifactRepository.createQueryBuilder).not.toHaveBeenCalled();
    });

    it.each(['.csv', '.CSV'])('shortens a long name to 255 and keeps %s', async (extension) => {
      rows = [workbookRow(['ELA'])];
      await saveSample('ELA', sampleFile(`${'a'.repeat(296)}${extension}`));
      expect(rows[1].fileName).toBe(`${'a'.repeat(251)}${extension}`);
      expect(events()[0].detail).toBe(`sample data, ELA (${rows[1].fileName})`);
    });

    it('does not split a character in two when shortening a name', async () => {
      rows = [workbookRow(['ELA'])];
      await saveSample('ELA', sampleFile(`${'a'.repeat(250)}😀${'a'.repeat(20)}.csv`));
      expect(rows[1].fileName).toBe(`${'a'.repeat(250)}.csv`);
    });
  });

  describe('replacing a workbook that has sample data', () => {
    const removal = async (assessments: string[], confirmed: string[] = []) => {
      const error = await rejection(saveWorkbook(assessments, confirmed));
      expect(error.getStatus()).toBe(409);
      expect(writes()).toEqual([]);
      return error.getResponse();
    };
    const confirmationFor = (...sampleDataToDelete: string[]) => ({
      type: 'Warning',
      title: 'Sample data will be deleted.',
      data: { sampleDataToDelete },
    });

    it('asks before deleting sample data', async () => {
      rows = [workbookRow(['ELA', 'Math']), sampleRow(2, 'ELA'), sampleRow(3, 'Math')];
      await expect(removal(['ELA', 'Science'])).resolves.toEqual(confirmationFor('Math'));
    });

    it('deletes the confirmed sample data and keeps the rest', async () => {
      const ela = sampleRow(2, 'ELA');
      rows = [workbookRow(['ELA', 'Math']), { ...ela }, sampleRow(3, 'Math')];
      const { artifacts } = await saveWorkbook(['ELA', 'Science'], ['Math']);

      expect(rows.map((row) => row.certificationRunArtifactId)).toEqual([1, 2]);
      expect(rows[1]).toEqual(ela);
      expect(events().filter((entry) => entry.event === CERT_RUN_EVENT.ARTIFACT_REMOVED)).toEqual([
        expect.objectContaining({ detail: 'sample data, Math (math.csv)' }),
      ]);
      expect(events()).toHaveLength(2);
      expect(artifacts.map(({ assessmentName, status }) => [assessmentName, status])).toEqual([
        [null, 'PENDING_VALIDATION'],
        ['ELA', 'PENDING_VALIDATION'],
        ['Science', 'MISSING'],
      ]);
    });

    it('asks again with every name when the confirmation is out of date', async () => {
      rows = [
        workbookRow(['ELA', 'Math', 'Science']),
        sampleRow(2, 'ELA'),
        sampleRow(3, 'Science'),
        sampleRow(4, 'Math'),
      ];
      await expect(removal(['ELA'], ['Math'])).resolves.toEqual(confirmationFor('Math', 'Science'));
    });

    it('accepts a removal whose line break multipart rewrote', async () => {
      rows = [workbookRow(['Reading\nGrade 3']), sampleRow(2, 'Reading\nGrade 3')];

      await saveWorkbook(['Math'], ['Reading\r\nGrade 3']);

      expect(rows.map((row) => row.certificationRunArtifactId)).toEqual([1]);
    });

    it('asks nothing for a dropped assessment without a file', async () => {
      rows = [workbookRow(['ELA', 'Math']), sampleRow(2, 'ELA')];
      await saveWorkbook(['ELA']);
      expect(txArtifacts.delete).not.toHaveBeenCalled();
      expect(events()).toHaveLength(1);
    });

    it('keeps the file of an assessment whose name changes case only', async () => {
      rows = [workbookRow(['ELA']), sampleRow(2, 'ELA')];
      await saveWorkbook(['Ela']);
      expect(rows[1]).toEqual(
        expect.objectContaining({
          certificationRunArtifactId: 2,
          assessmentName: 'Ela',
          fileName: 'ela.csv',
          uploadedAt,
        }),
      );
      expect(txArtifacts.delete).not.toHaveBeenCalled();
      expect(events()).toHaveLength(1);
    });
  });

  describe('findFile', () => {
    beforeEach(() => {
      rows = [workbookRow(['ELA']), sampleRow(2, 'ELA', { certificationRunId: 8 })];
    });

    it('returns the stored bytes', async () => {
      await expect(service.findFile(7, 1)).resolves.toEqual({
        kind: 'MAPPING_WORKBOOK',
        fileName: 'old-mapping.xlsx',
        content: Buffer.from('workbook bytes'),
      });
      expect(artifactRepository.findOne).toHaveBeenCalledWith({
        where: { certificationRunId: 7, certificationRunArtifactId: 1 },
        select: { certificationRunArtifactId: true, kind: true, fileName: true, content: true },
      });
    });

    it("answers 404 for another run's file", async () => {
      await expect(service.findFile(7, 2)).rejects.toThrow(NotFoundException);
    });
  });
});
