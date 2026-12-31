import 'reflect-metadata';
import { CERT_ARTIFACT_MESSAGES, CERT_RUN_ARTIFACT_KIND } from '@edanalytics/models';
import { EdfiTenant } from '@edanalytics/models-server';
import {
  CallHandler,
  ClassSerializerInterceptor,
  ExecutionContext,
  INestApplication,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { MulterModule } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import config from 'config';
import request from 'supertest';
import { AggregateErrorFilter } from '../app/aggregate-error.filter';
import { createGlobalValidationPipe } from '../app/global-validation-pipe';
import { SbEnvironmentEdfiTenantInterceptor } from '../app/sb-environment-edfi-tenant.interceptor';
import {
  artifactUploadOptions,
  CertificationRunArtifactsController,
} from './certification-run-artifacts.controller';
import { CertificationRunArtifactsService } from './certification-run-artifacts.service';
import { CertificationRunsService } from './certification-runs.service';
import { CertificationSupportInterceptor } from './certification-support.interceptor';

const BASE = '/teams/2/edfi-tenants/10/certification/runs/7/artifacts';
const MB = 1024 * 1024;
const FILE_NAME = 'evaluación ñ.csv';
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const artifacts = {
  list: jest.fn(),
  saveMappingWorkbook: jest.fn(),
  saveSampleData: jest.fn(),
  findFile: jest.fn(),
};
const runs = { findTeamRun: jest.fn() };
const run = { certificationRunId: 7, certificationModel: 'ASSESSMENTS', status: 'DRAFT' };
const saved = { maxFileMb: 1, artifacts: [] };

const binary = (res: request.Response, done: (error: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => done(null, Buffer.concat(chunks)));
};

describe('assessments run files over HTTP', () => {
  let app: INestApplication;
  const configured = config.CERT_ASSESSMENTS_MAX_FILE_MB;

  beforeAll(async () => {
    config.CERT_ASSESSMENTS_MAX_FILE_MB = 1;
    const module = await Test.createTestingModule({
      imports: [MulterModule.registerAsync({ useFactory: artifactUploadOptions })],
      controllers: [CertificationRunArtifactsController],
      providers: [
        { provide: CertificationRunArtifactsService, useValue: artifacts },
        { provide: CertificationRunsService, useValue: runs },
      ],
    })
      .overrideInterceptor(SbEnvironmentEdfiTenantInterceptor)
      .useValue({
        intercept: (context: ExecutionContext, next: CallHandler) => {
          const req = context.switchToHttp().getRequest();
          req.edfiTenant = Object.assign(new EdfiTenant(), { id: 10 });
          req.user = { id: 42 };
          return next.handle();
        },
      })
      .overrideInterceptor(CertificationSupportInterceptor)
      .useValue({ intercept: (_context: ExecutionContext, next: CallHandler) => next.handle() })
      .compile();
    app = module.createNestApplication();
    app.useGlobalFilters(new AggregateErrorFilter());
    app.useGlobalPipes(createGlobalValidationPipe());
    app.useGlobalInterceptors(
      new ClassSerializerInterceptor(app.get(Reflector), { excludeExtraneousValues: true }),
    );
    await app.init();
  });

  afterAll(async () => {
    config.CERT_ASSESSMENTS_MAX_FILE_MB = configured;
    await app.close();
  });

  beforeEach(() => {
    jest.resetAllMocks();
    runs.findTeamRun.mockResolvedValue(run);
    artifacts.saveMappingWorkbook.mockResolvedValue(saved);
    artifacts.saveSampleData.mockResolvedValue(saved);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const put = (path: string) => request(app.getHttpServer()).put(`${BASE}/${path}`);
  const uploadedFile = () => artifacts.saveMappingWorkbook.mock.calls[0][1];

  const expectNothingSaved = () => {
    expect(artifacts.saveMappingWorkbook).not.toHaveBeenCalled();
    expect(artifacts.saveSampleData).not.toHaveBeenCalled();
  };

  it('lists the files of the run', async () => {
    artifacts.list.mockResolvedValue(saved);

    await request(app.getHttpServer()).get(BASE).expect(200, saved);

    expect(artifacts.list).toHaveBeenCalledWith(7);
  });

  it('gives the service the exact bytes and a file name with accents', async () => {
    const content = Buffer.from([0, 255, 13, 10, 0x50, 0x4b, 200]);

    await put('mapping-workbook').attach('file', content, FILE_NAME).expect(200, saved);

    expect(artifacts.saveMappingWorkbook).toHaveBeenCalledWith(
      run,
      { fileName: FILE_NAME, content },
      [],
      42,
    );
  });

  it.each([[['Math']], [['Math', 'Science']], [[]]])(
    'passes the confirmed removals %j as a list',
    async (names: string[]) => {
      const upload = put('mapping-workbook').attach('file', Buffer.from('a'), 'a.xlsx');
      names.forEach((name) => upload.field('confirmedRemovals', name));

      const { status } = await upload;

      expect(status).toBe(200);
      expect(artifacts.saveMappingWorkbook.mock.calls[0][2]).toEqual(names);
    },
  );

  it('passes the assessment name unchanged', async () => {
    const assessmentName = 'K-2 "Lectura/Español"';

    await put('sample-data')
      .attach('file', Buffer.from('a\n1'), FILE_NAME)
      .field('assessmentName', assessmentName)
      .expect(200, saved);

    expect(artifacts.saveSampleData).toHaveBeenCalledWith(
      run,
      { fileName: FILE_NAME, content: Buffer.from('a\n1') },
      assessmentName,
      42,
    );
  });

  it('accepts a file of exactly the limit', async () => {
    const content = Buffer.alloc(MB, 'a');

    await put('mapping-workbook').attach('file', content, 'a.xlsx').expect(200);

    expect(uploadedFile().content.equals(content)).toBe(true);
  });

  it.each(['mapping-workbook', 'sample-data'])(
    'refuses one byte over the limit on %s like any other refused file',
    async (path) => {
      const response = await put(path)
        .field('assessmentName', 'ELA')
        .attach('file', Buffer.alloc(MB + 1, 'a'), 'a.csv')
        .expect(400);

      expect(response.body.data).toEqual({ problems: [CERT_ARTIFACT_MESSAGES.tooBig(1)] });
      expect(response.body.data.problems).toEqual(['Files can be up to 1 MB.']);
      expectNothingSaved();
    },
  );

  it.each(['mapping-workbook', 'sample-data'])('asks for a file on %s', async (path) => {
    const response = await put(path).field('assessmentName', 'ELA').expect(400);

    expect(response.body.data).toEqual({ problems: [CERT_ARTIFACT_MESSAGES.noFile] });
    expectNothingSaved();
  });

  it.each([
    ['missing', []],
    ['blank', ['']],
    ['repeated', ['ELA', 'Math']],
  ])('refuses sample data with the assessment name %s', async (_case, names: string[]) => {
    const upload = put('sample-data').attach('file', Buffer.from('a'), 'a.csv');
    names.forEach((name) => upload.field('assessmentName', name));

    const { status } = await upload;

    expect(status).toBe(400);
    expectNothingSaved();
  });

  it('refuses a confirmed removal that is not text', async () => {
    const { status } = await put('mapping-workbook')
      .attach('file', Buffer.from('a'), 'a.xlsx')
      .field('confirmedRemovals[name]', 'Math');

    expect(status).toBe(400);
    expectNothingSaved();
  });

  it('refuses a field too long to be an assessment name', async () => {
    const { status } = await put('sample-data')
      .attach('file', Buffer.from('a'), 'a.csv')
      .field('assessmentName', 'a'.repeat(5000));

    expect(status).toBe(400);
    expectNothingSaved();
  });

  const raw = (body: string, contentType = 'multipart/form-data; boundary=x') =>
    put('mapping-workbook').set('Content-Type', contentType).send(body);
  const part = (disposition: string) =>
    `--x\r\nContent-Disposition: form-data; ${disposition}\r\n\r\ndata\r\n--x--\r\n`;

  it.each<[string, () => PromiseLike<{ status: number }>]>([
    [
      'a second file',
      () =>
        put('mapping-workbook')
          .attach('file', Buffer.from('a'), 'a.xlsx')
          .attach('file', Buffer.from('b'), 'b.xlsx'),
    ],
    ['another field name', () => put('mapping-workbook').attach('other', Buffer.from('a'), 'a')],
    ['a body cut short', () => raw('--x\r\nContent-Disposition: form-data; name="file"')],
    ['a broken part header', () => raw('--x\r\nnot a header\u0000\r\n\r\ndata\r\n--x--\r\n')],
    ['no boundary', () => raw('data', 'multipart/form-data')],
    ['another multipart type', () => raw('data', 'multipart/mixed; boundary=x')],
    ['a field with no name', () => raw(part('name=""'))],
    ['a NUL in the file name', () => raw(part(`name="file"; filename*=utf-8''a%00.xlsx`))],
    ['a JSON body', () => put('mapping-workbook').send({ confirmedRemovals: ['Math'] })],
  ])('answers %s with a 4xx', async (_case, send) => {
    const { status } = await send();

    expect(status).toBeGreaterThanOrEqual(400);
    expect(status).toBeLessThan(500);
    expectNothingSaved();
  });

  it.each([
    [CERT_RUN_ARTIFACT_KIND.SAMPLE_DATA, FILE_NAME, 'text/csv'],
    [CERT_RUN_ARTIFACT_KIND.MAPPING_WORKBOOK, 'mapeo año.xlsx', XLSX_TYPE],
  ])('downloads %s as an attachment', async (kind, fileName, contentType) => {
    const content = Buffer.from([0, 255, 13, 10, 0xf1]);
    artifacts.findFile.mockResolvedValue({ kind, fileName, content });

    const response = await request(app.getHttpServer())
      .get(`${BASE}/3/file`)
      .buffer(true)
      .parse(binary)
      .expect(200);

    expect(artifacts.findFile).toHaveBeenCalledWith(7, 3);
    expect(response.body.equals(content)).toBe(true);
    expect(response.headers['content-type']).toBe(contentType);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['content-disposition']).toMatch(/^attachment; /);
    expect(response.headers['content-disposition']).toContain(
      `filename*=UTF-8''${encodeURIComponent(fileName)}`,
    );
  });

  it('keeps quotes and line breaks of a file name inside the download header', async () => {
    const fileName = `a"; b\\c'(1)*\r\n.csv`;
    artifacts.findFile.mockResolvedValue({
      kind: CERT_RUN_ARTIFACT_KIND.SAMPLE_DATA,
      fileName,
      content: Buffer.from('a'),
    });

    const response = await request(app.getHttpServer()).get(`${BASE}/3/file`).expect(200);

    expect(response.headers['content-disposition']).toBe(
      `attachment; filename="a?; b?c'(1)*??.csv"; ` +
        `filename*=UTF-8''a%22%3B%20b%5Cc%27%281%29%2A%0D%0A.csv`,
    );
  });

  it('keeps the cells of a refused file out of the logs and the answer', async () => {
    const real = new CertificationRunArtifactsService({} as never, {} as never);
    artifacts.saveSampleData.mockImplementation((...args: Parameters<typeof real.saveSampleData>) =>
      real.saveSampleData(...args),
    );
    const levels = ['log', 'error', 'warn', 'debug', 'verbose', 'fatal'] as const;
    const spies = levels.flatMap((level) => [
      jest.spyOn(Logger.prototype, level),
      jest.spyOn(Logger, level),
    ]);

    for (const content of ['a,b\nSECRET-VALUE,2,3', `a\n${'SECRET-VALUE'.repeat(MB / 10)}`]) {
      const response = await put('sample-data')
        .field('assessmentName', 'ELA')
        .attach('file', Buffer.from(content), 'a.csv')
        .expect(400);

      expect(response.body.data.problems).toHaveLength(1);
      expect(response.text).not.toContain('SECRET-VALUE');
    }
    spies.forEach((spy) => expect(JSON.stringify(spy.mock.calls)).not.toContain('SECRET-VALUE'));
  });
});
