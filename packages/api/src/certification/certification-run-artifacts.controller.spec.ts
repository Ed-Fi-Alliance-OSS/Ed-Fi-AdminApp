import 'reflect-metadata';
import { CERT_ARTIFACT_MESSAGES } from '@edanalytics/models';
import { NotFoundException, RequestMethod } from '@nestjs/common';
import { INTERCEPTORS_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { MulterModule } from '@nestjs/platform-express';
import { SbEnvironmentEdfiTenantInterceptor } from '../app/sb-environment-edfi-tenant.interceptor';
import { AUTHORIZE_KEY } from '../auth/authorization/authorize.decorator';
import {
  artifactUploadOptions,
  CertificationRunArtifactsController,
} from './certification-run-artifacts.controller';
import { CertificationSupportInterceptor } from './certification-support.interceptor';
import { CertificationModule } from './certification.module';

const READ = 'team.sb-environment.edfi-tenant.ods.certification:read';
const RUN = 'team.sb-environment.edfi-tenant.ods.certification:run';
const subject = { id: '__filtered__', edfiTenantId: 'edfiTenantId', teamId: 'teamId' };

type Handler = keyof CertificationRunArtifactsController;

describe('CertificationRunArtifactsController', () => {
  const edfiTenant = { id: 10 } as never;
  const certificationRun = { certificationRunId: 7, status: 'DRAFT' };
  const validOdsIds = new Set([5]);
  const file = { originalname: 'a.csv', buffer: Buffer.from('a') };
  const session = { id: 9 } as never;
  let artifactsService: Record<string, jest.Mock>;
  let runsService: { findTeamRun: jest.Mock };
  let controller: CertificationRunArtifactsController;

  beforeEach(() => {
    artifactsService = {
      list: jest.fn(),
      saveMappingWorkbook: jest.fn(),
      saveSampleData: jest.fn(),
      findFile: jest.fn(),
    };
    runsService = { findTeamRun: jest.fn().mockResolvedValue(certificationRun) };
    controller = new CertificationRunArtifactsController(
      artifactsService as never,
      runsService as never,
    );
  });

  it("lives under one run's artifacts", () => {
    expect(Reflect.getMetadata(PATH_METADATA, CertificationRunArtifactsController)).toBe(
      'teams/:teamId/edfi-tenants/:edfiTenantId/certification/runs/:runId/artifacts',
    );
  });

  it('resolves the environment, then refuses unsupported data models', () => {
    expect(Reflect.getMetadata(INTERCEPTORS_METADATA, CertificationRunArtifactsController)).toEqual(
      [SbEnvironmentEdfiTenantInterceptor, CertificationSupportInterceptor],
    );
  });

  it('is registered with the upload limit, the only size check there is', () => {
    const imports = Reflect.getMetadata('imports', CertificationModule);
    const multer = imports.find(({ module }: { module?: unknown }) => module === MulterModule);

    expect(multer.providers).toContainEqual(
      expect.objectContaining({ useFactory: artifactUploadOptions }),
    );
    expect(Reflect.getMetadata('controllers', CertificationModule)).toContain(
      CertificationRunArtifactsController,
    );
  });

  it.each<[Handler, RequestMethod, string, string]>([
    ['list', RequestMethod.GET, '/', READ],
    ['saveMappingWorkbook', RequestMethod.PUT, 'mapping-workbook', RUN],
    ['saveSampleData', RequestMethod.PUT, 'sample-data', RUN],
    ['download', RequestMethod.GET, ':artifactId/file', READ],
  ])('%s asks for its privilege', (name, method, path, privilege) => {
    const handler = CertificationRunArtifactsController.prototype[name];
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(method);
    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(path);
    expect(Reflect.getMetadata(AUTHORIZE_KEY, handler)).toEqual({ privilege, subject });
  });

  it.each<[Handler, () => Promise<unknown>]>([
    ['list', () => controller.list(2, edfiTenant, 7, validOdsIds)],
    [
      'saveMappingWorkbook',
      () =>
        controller.saveMappingWorkbook(
          2,
          edfiTenant,
          7,
          validOdsIds,
          file,
          { confirmedRemovals: [] },
          session,
        ),
    ],
    [
      'saveSampleData',
      () =>
        controller.saveSampleData(
          2,
          edfiTenant,
          7,
          validOdsIds,
          file,
          { assessmentName: 'ELA' },
          session,
        ),
    ],
    ['download', () => controller.download(2, edfiTenant, 7, 3, validOdsIds, {} as never)],
  ])("%s is a 404 for a run that isn't the team's", async (_name, call) => {
    runsService.findTeamRun.mockRejectedValue(new NotFoundException());

    await expect(call()).rejects.toBeInstanceOf(NotFoundException);

    expect(runsService.findTeamRun).toHaveBeenCalledWith({
      runId: 7,
      teamId: 2,
      edfiTenantId: 10,
      validOdsIds: expect.any(Function),
    });
    expect(runsService.findTeamRun.mock.calls[0][0].validOdsIds(10)).toBe(validOdsIds);
    Object.values(artifactsService).forEach((method) => expect(method).not.toHaveBeenCalled());
  });

  it('refuses an upload with no file', async () => {
    await expect(
      controller.saveMappingWorkbook(
        2,
        edfiTenant,
        7,
        validOdsIds,
        undefined,
        { confirmedRemovals: [] },
        session,
      ),
    ).rejects.toMatchObject({
      status: 400,
      response: { data: { problems: [CERT_ARTIFACT_MESSAGES.noFile] } },
    });
    expect(artifactsService.saveMappingWorkbook).not.toHaveBeenCalled();
  });
});
