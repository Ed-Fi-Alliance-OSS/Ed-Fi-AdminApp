import { INestApplication } from '@nestjs/common';
import { ArtifactService } from './artifact/artifact.service';
import { CatalogService } from './catalog/catalog.service';
import { startCertificationRuntime } from './start-certification-runtime';

jest.mock('config', () => ({
  __esModule: true,
  get CERT_ENABLED() {
    return process.env.CERT_ENABLED;
  },
}));

describe('startCertificationRuntime', () => {
  const collections = [{ certificationType: 'SIS', root: '/runtime/SIS' }];
  let artifactService: {
    ensureRuntimeReady: jest.Mock;
    isRunTimeReady: boolean;
    currentRef: string;
    collections: typeof collections;
  };
  let catalogService: { sync: jest.Mock };
  let app: INestApplication;
  let get: jest.Mock;

  beforeEach(() => {
    delete process.env.CERT_ENABLED;
    artifactService = {
      ensureRuntimeReady: jest.fn().mockResolvedValue(undefined),
      isRunTimeReady: true,
      currentRef: 'v2.2.0',
      collections,
    };
    catalogService = { sync: jest.fn().mockResolvedValue([]) };
    get = jest.fn((token: unknown) =>
      token === ArtifactService
        ? artifactService
        : token === CatalogService
          ? catalogService
          : undefined,
    );
    app = { get } as unknown as INestApplication;
  });

  afterEach(() => {
    delete process.env.CERT_ENABLED;
  });

  it('skips everything when CERT_ENABLED is false', async () => {
    process.env.CERT_ENABLED = 'false';

    await startCertificationRuntime(app);

    expect(get).not.toHaveBeenCalled();
  });

  it('syncs the catalog when the runtime is ready', async () => {
    await startCertificationRuntime(app);

    expect(catalogService.sync).toHaveBeenCalledWith('v2.2.0', collections);
  });

  it('skips catalog sync when the runtime is not ready', async () => {
    artifactService.isRunTimeReady = false;

    await startCertificationRuntime(app);

    expect(catalogService.sync).not.toHaveBeenCalled();
  });

  it('never rejects when runtime setup throws', async () => {
    artifactService.ensureRuntimeReady.mockRejectedValue(new Error('x'));

    await expect(startCertificationRuntime(app)).resolves.toBeUndefined();
  });
});
