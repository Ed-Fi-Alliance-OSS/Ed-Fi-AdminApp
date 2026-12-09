import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import childProcess from 'child_process';
import { createHash } from 'crypto';
import { EventEmitter } from 'events';
import { ArtifactService } from './artifact.service';
import { resolveNpmCommand } from './npm-command';

jest.mock('./npm-command');
const mockResolveNpmCommand = jest.mocked(resolveNpmCommand);

jest.mock('config', () => ({
  __esModule: true,
  get CERT_BRUNO_SRC_REF() {
    return process.env.CERT_BRUNO_SRC_REF;
  },
  get CERT_BRUNO_SRC_CHECKSUM() {
    return process.env.CERT_BRUNO_SRC_CHECKSUM;
  },
  get CERT_BRUNO_ON_DOWNLOAD_ERROR() {
    return process.env.CERT_BRUNO_ON_DOWNLOAD_ERROR;
  },
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeZipBuffer(): Buffer {
  // Real checksum of an empty-ish buffer - we only test the hash comparison
  // logic, not actual ZIP extraction, so any non-empty buffer works here.
  return Buffer.from('fake-zip-content');
}

function sha256(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

// Mirrors the private surface of ArtifactService that these tests exercise
// directly. Kept structurally compatible so we can access private members
// without resorting to `any`.
type ArtifactServiceInternal = {
  targetDownloadRef: string | undefined;
  expectedChecksum: string | undefined;
  onDownloadError: string;
  runtimeRoot: string;
  isRuntimeReady: boolean;
  handleDownloadError(message: string): void;
  extractArtifact(zip: Buffer): void;
  logger: { warn(message: string): void };
  downloadArtifact(): Promise<Buffer | null>;
  ensureRuntime(): Promise<void>;
  installRuntimeDependencies(): Promise<void>;
};

const asInternal = (svc: ArtifactService): ArtifactServiceInternal =>
  svc as unknown as ArtifactServiceInternal;

const VALID_ENV: NodeJS.ProcessEnv = {
  CERT_BRUNO_SRC_REF: 'v2.1.0',
  CERT_BRUNO_SRC_CHECKSUM: 'aabbcc',
  CERT_BRUNO_ON_DOWNLOAD_ERROR: 'error',
};

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

let savedEnv: NodeJS.ProcessEnv;

beforeEach(() => {
  savedEnv = { ...process.env };
  // Clear all CERT_ variables before each test
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('CERT_')) delete process.env[key];
  }
});

afterEach(() => {
  // Restore original environment
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('CERT_')) delete process.env[key];
  }
  Object.assign(process.env, savedEnv);
  jest.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Constructor validation
// ---------------------------------------------------------------------------

describe('ArtifactService: constructor validation', () => {
  it('throws when source ref is not configured (error mode)', () => {
    process.env.CERT_BRUNO_ON_DOWNLOAD_ERROR = 'error';
    process.env.CERT_BRUNO_SRC_CHECKSUM = 'aabbcc';
    expect(() => new ArtifactService()).toThrow(/CERT_BRUNO_SRC_REF/);
  });

  it('only warns when source ref is not configured (warning mode)', () => {
    process.env.CERT_BRUNO_ON_DOWNLOAD_ERROR = 'warning';
    process.env.CERT_BRUNO_SRC_CHECKSUM = 'aabbcc';
    expect(() => new ArtifactService()).not.toThrow();
  });

  it('throws when checksum is missing (error mode)', () => {
    process.env.CERT_BRUNO_SRC_REF = 'v2.1.0';
    process.env.CERT_BRUNO_ON_DOWNLOAD_ERROR = 'error';
    expect(() => new ArtifactService()).toThrow(/CERT_BRUNO_SRC_CHECKSUM/);
  });

  it('only warns when checksum is missing (warning mode)', () => {
    process.env.CERT_BRUNO_SRC_REF = 'v2.1.0';
    process.env.CERT_BRUNO_ON_DOWNLOAD_ERROR = 'warning';
    expect(() => new ArtifactService()).not.toThrow();
  });

  it('uses CERT_BRUNO_SRC_REF as targetDownloadRef', () => {
    Object.assign(process.env, VALID_ENV);
    const svc = new ArtifactService();
    expect(asInternal(svc).targetDownloadRef).toBe('v2.1.0');
  });

  it('defaults onDownloadError to "error" when not set', () => {
    Object.assign(process.env, VALID_ENV);
    delete process.env.CERT_BRUNO_ON_DOWNLOAD_ERROR;
    const svc = new ArtifactService();
    expect(asInternal(svc).onDownloadError).toBe('error');
  });
});

// ---------------------------------------------------------------------------
// handleDownloadError
// ---------------------------------------------------------------------------

describe('ArtifactService: handleDownloadError', () => {
  it('throws in error mode', () => {
    Object.assign(process.env, VALID_ENV);
    const svc = new ArtifactService();
    expect(() => asInternal(svc).handleDownloadError('boom')).toThrow('boom');
  });

  it('does not throw in warning mode', () => {
    Object.assign(process.env, { ...VALID_ENV, CERT_BRUNO_ON_DOWNLOAD_ERROR: 'warning' });
    const svc = new ArtifactService();
    expect(() => asInternal(svc).handleDownloadError('soft fail')).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// downloadArtifact - fetch mocking
// ---------------------------------------------------------------------------

describe('ArtifactService: downloadArtifact', () => {
  let svc: ArtifactService;
  const fakeZip = makeZipBuffer();
  const correctHash = sha256(fakeZip);

  beforeEach(() => {
    Object.assign(process.env, {
      ...VALID_ENV,
      CERT_BRUNO_SRC_CHECKSUM: correctHash,
    });
    svc = new ArtifactService();
  });

  it('returns a Buffer when metadata and zip fetch succeed and checksums match', async () => {
    const metadata = { zipFileName: 'sis-v2.1.0.zip', sha256: correctHash };
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => metadata })
      .mockResolvedValueOnce({ ok: true, arrayBuffer: async () => new Uint8Array(fakeZip).buffer });

    const result = await asInternal(svc).downloadArtifact();
    expect(result).toBeInstanceOf(Buffer);
    expect((result as Buffer).equals(fakeZip)).toBe(true);
  });

  it('throws when metadata fetch returns a non-OK status (error mode)', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce({ ok: false, status: 500 });

    await expect(asInternal(svc).downloadArtifact()).rejects.toThrow(/HTTP 500/);
  });

  it('throws when ZIP fetch returns a non-OK status (error mode)', async () => {
    const metadata = { zipFileName: 'sis-v2.1.0.zip', sha256: correctHash };
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => metadata })
      .mockResolvedValueOnce({ ok: false, status: 500 });

    await expect(asInternal(svc).downloadArtifact()).rejects.toThrow(/HTTP 500/);
  });

  it('throws when metadata sha256 does not match downloaded buffer (error mode)', async () => {
    const metadata = { zipFileName: 'sis-v2.1.0.zip', sha256: '0'.repeat(64) };
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => metadata })
      .mockResolvedValueOnce({ ok: true, arrayBuffer: async () => new Uint8Array(fakeZip).buffer });

    await expect(asInternal(svc).downloadArtifact()).rejects.toThrow(
      /checksum mismatch.*metadata/i,
    );
  });

  it('throws when CERT_BRUNO_SRC_CHECKSUM does not match downloaded buffer (error mode)', async () => {
    // metadata hash matches buffer, but the env var checksum doesn't
    const metadata = { zipFileName: 'sis-v2.1.0.zip', sha256: correctHash };
    asInternal(svc).expectedChecksum = 'deadbeef';

    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => metadata })
      .mockResolvedValueOnce({ ok: true, arrayBuffer: async () => new Uint8Array(fakeZip).buffer });

    await expect(asInternal(svc).downloadArtifact()).rejects.toThrow(/CERT_BRUNO_SRC_CHECKSUM/);
  });

  it('downloads a zip whose name carries build metadata', async () => {
    const zipFileName = 'certification-0.0.0-main.25+f41d657.zip';
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ zipFileName, sha256: correctHash }) })
      .mockResolvedValueOnce({ ok: true, arrayBuffer: async () => new Uint8Array(fakeZip).buffer });

    await asInternal(svc).downloadArtifact();

    expect(global.fetch).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/v2\.1\.0\/certification-0\.0\.0-main\.25\+f41d657\.zip$/),
    );
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['a path', '../evil.zip'],
    ['not a zip', 'artifact.tar.gz'],
    ['zip-like', 'artifact-zip'],
  ])('refuses a %s metadata.zipFileName without downloading', async (_case, zipFileName) => {
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ zipFileName, sha256: correctHash }),
    });

    await expect(asInternal(svc).downloadArtifact()).rejects.toThrow(/zipFileName/);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['missing', undefined],
    ['malformed', 'wronghash'],
  ])('refuses a %s metadata.sha256 without downloading', async (_case, sha256) => {
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ zipFileName: 'sis-v2.1.0.zip', sha256 }),
    });

    await expect(asInternal(svc).downloadArtifact()).rejects.toThrow(/sha256/);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('returns null (no throw) in warning mode when fetch fails', async () => {
    Object.assign(process.env, { CERT_BRUNO_ON_DOWNLOAD_ERROR: 'warning' });
    // Re-create service with warning mode
    const warnSvc = new ArtifactService();
    global.fetch = jest.fn().mockResolvedValueOnce({ ok: false, status: 503 });

    const result = await asInternal(warnSvc).downloadArtifact();
    expect(result).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// ensureRuntimeReady - ref-based - skip logic
// ---------------------------------------------------------------------------

describe('ArtifactService: ensureRuntimeReady ref-check', () => {
  let svc: ArtifactService;
  const runtimeRoot = path.join(os.tmpdir(), `cert-test-${Date.now()}`);

  beforeEach(() => {
    Object.assign(process.env, {
      ...VALID_ENV,
    });
    svc = new ArtifactService();
    asInternal(svc).runtimeRoot = runtimeRoot;
  });

  afterEach(() => {
    try {
      fs.rmSync(runtimeRoot, { recursive: true, force: true });
    } catch (_) {
      /* ignore */
    }
  });

  it('skips download when persisted ref matches target download ref and node_modules exists', async () => {
    // Set up the runtime folder with matching .ref and node_modules
    fs.mkdirSync(path.join(runtimeRoot, 'node_modules'), { recursive: true });
    fs.writeFileSync(path.join(runtimeRoot, '.ref'), 'v2.1.0', 'utf8');
    // targetDownloadRef is 'v2.1.0' (tag, no commit set)

    const ensureRuntime = jest.spyOn(asInternal(svc), 'ensureRuntime');

    await svc.ensureRuntimeReady();

    expect(ensureRuntime).not.toHaveBeenCalled();
    expect(asInternal(svc).isRuntimeReady).toBe(true);
  });

  it('triggers download when persisted ref differs from target download ref', async () => {
    fs.mkdirSync(path.join(runtimeRoot, 'node_modules'), { recursive: true });
    fs.writeFileSync(path.join(runtimeRoot, '.ref'), 'v1.0.0', 'utf8'); // stale ref

    const ensureRuntime = jest.spyOn(asInternal(svc), 'ensureRuntime').mockResolvedValue(undefined);

    await svc.ensureRuntimeReady();

    expect(ensureRuntime).toHaveBeenCalledTimes(1);
  });

  it('triggers download when .ref file is missing', async () => {
    fs.mkdirSync(path.join(runtimeRoot, 'node_modules'), { recursive: true });
    // No .ref file

    const ensureRuntime = jest.spyOn(asInternal(svc), 'ensureRuntime').mockResolvedValue(undefined);

    await svc.ensureRuntimeReady();

    expect(ensureRuntime).toHaveBeenCalledTimes(1);
  });

  it('triggers download when node_modules is missing even if ref matches', async () => {
    fs.mkdirSync(runtimeRoot, { recursive: true });
    fs.writeFileSync(path.join(runtimeRoot, '.ref'), 'v2.1.0', 'utf8');
    // No node_modules

    const ensureRuntime = jest.spyOn(asInternal(svc), 'ensureRuntime').mockResolvedValue(undefined);

    await svc.ensureRuntimeReady();

    expect(ensureRuntime).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// installRuntimeDependencies / brunoCliPath (AC-466)
// ---------------------------------------------------------------------------

const fakeStderr = () => Object.assign(new EventEmitter(), { setEncoding: jest.fn() });

const fakeChild = ({
  code,
  stderr,
  error,
  signal,
}: {
  code?: number | null;
  stderr?: string;
  error?: Error;
  signal?: NodeJS.Signals;
}) => {
  const child = Object.assign(new EventEmitter(), { stderr: fakeStderr() });
  setImmediate(() => {
    if (stderr) child.stderr.emit('data', stderr);
    if (error) child.emit('error', error);
    child.emit('close', error ? -2 : code, signal ?? null);
  });
  return child;
};

describe('ArtifactService: installRuntimeDependencies', () => {
  const savedEnv = { ...process.env };
  let tmpRoot: string;
  let service: ArtifactService;

  beforeEach(() => {
    Object.assign(process.env, VALID_ENV);
    service = new ArtifactService();
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'artifact-install-'));
    asInternal(service).runtimeRoot = tmpRoot;
    fs.writeFileSync(path.join(tmpRoot, 'package.json'), '{}');
    mockResolveNpmCommand.mockReturnValue({
      command: process.execPath,
      prefixArgs: [path.join('fake', 'npm', 'bin', 'npm-cli.js')],
    });
  });

  afterEach(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
    process.env = { ...savedEnv };
    jest.restoreAllMocks();
  });

  it('refuses to install without a lockfile (fails closed)', async () => {
    const spawn = jest.spyOn(childProcess, 'spawn');
    await expect(asInternal(service).installRuntimeDependencies()).rejects.toThrow(
      'refusing to install unpinned dependencies',
    );
    expect(spawn).not.toHaveBeenCalled();
  });

  it('runs npm ci only and throws when it fails (no npm install fallback)', async () => {
    fs.writeFileSync(path.join(tmpRoot, 'package-lock.json'), '{}');
    const spawn = jest
      .spyOn(childProcess, 'spawn')
      .mockImplementation(() => fakeChild({ code: 1, stderr: 'boom' }) as never);

    await expect(asInternal(service).installRuntimeDependencies()).rejects.toThrow(
      'Bruno runtime dependencies could not be installed',
    );
    expect(spawn).toHaveBeenCalledTimes(1);
    const args = JSON.stringify(spawn.mock.calls[0][1]);
    expect(args).toContain('ci');
    expect(args).not.toContain('install');
  });

  it('runs npm ci without a shell, as an argument array', async () => {
    fs.writeFileSync(path.join(tmpRoot, 'package-lock.json'), '{}');
    const spawn = jest
      .spyOn(childProcess, 'spawn')
      .mockImplementation(() => fakeChild({ code: 0 }) as never);

    await asInternal(service).installRuntimeDependencies();

    const [command, args, options] = spawn.mock.calls[0];
    expect(command).toBe(process.execPath);
    expect((args as string[])[0]).toMatch(/npm-cli\.js$/);
    expect(args).toEqual(expect.arrayContaining(['ci', '--ignore-scripts']));
    expect(options).toMatchObject({ shell: false, cwd: tmpRoot, timeout: 10 * 60 * 1000 });
  });

  it('propagates the Windows error when npm-cli.js is missing, without spawning', async () => {
    fs.writeFileSync(path.join(tmpRoot, 'package-lock.json'), '{}');
    mockResolveNpmCommand.mockImplementation(() => {
      throw new Error('npm-cli.js not found next to node.exe; cannot run npm without a shell');
    });
    const spawn = jest.spyOn(childProcess, 'spawn');

    await expect(asInternal(service).installRuntimeDependencies()).rejects.toThrow(
      'npm-cli.js not found',
    );
    expect(spawn).not.toHaveBeenCalled();
  });

  it('succeeds when npm ci succeeds', async () => {
    fs.writeFileSync(path.join(tmpRoot, 'package-lock.json'), '{}');
    jest.spyOn(childProcess, 'spawn').mockImplementation(() => fakeChild({ code: 0 }) as never);
    await expect(asInternal(service).installRuntimeDependencies()).resolves.toBeUndefined();
  });

  it('stays pending until npm ci exits (does not block)', async () => {
    fs.writeFileSync(path.join(tmpRoot, 'package-lock.json'), '{}');
    const child = Object.assign(new EventEmitter(), { stderr: fakeStderr() });
    jest.spyOn(childProcess, 'spawn').mockReturnValue(child as never);

    let settled = false;
    const install = asInternal(service)
      .installRuntimeDependencies()
      .then(() => {
        settled = true;
      });
    await new Promise((resolve) => setImmediate(resolve));
    expect(settled).toBe(false);

    child.emit('close', 0);
    await install;
    expect(settled).toBe(true);
  });

  it('throws when npm ci is killed (timeout) and logs the signal', async () => {
    fs.writeFileSync(path.join(tmpRoot, 'package-lock.json'), '{}');
    jest
      .spyOn(childProcess, 'spawn')
      .mockImplementation(() => fakeChild({ code: null, signal: 'SIGTERM' }) as never);
    const warn = jest.spyOn(asInternal(service).logger, 'warn').mockImplementation(() => undefined);

    await expect(asInternal(service).installRuntimeDependencies()).rejects.toThrow(
      'Bruno runtime dependencies could not be installed',
    );
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('SIGTERM'));
  });

  it('rejects when error is followed by close with code 0', async () => {
    fs.writeFileSync(path.join(tmpRoot, 'package-lock.json'), '{}');
    const child = Object.assign(new EventEmitter(), { stderr: fakeStderr() });
    jest.spyOn(childProcess, 'spawn').mockReturnValue(child as never);
    jest.spyOn(asInternal(service).logger, 'warn').mockImplementation(() => undefined);

    const install = asInternal(service).installRuntimeDependencies();
    child.emit('error', new Error('spawn npm EACCES'));
    child.emit('close', 0, null);

    await expect(install).rejects.toThrow('Bruno runtime dependencies could not be installed');
  });

  it('keeps the start and the end of long npm ci stderr', async () => {
    fs.writeFileSync(path.join(tmpRoot, 'package-lock.json'), '{}');
    const stderr = `npm ERR! code E404\n${'x'.repeat(10_000)}\nnpm ERR! A complete log of this run`;
    jest
      .spyOn(childProcess, 'spawn')
      .mockImplementation(() => fakeChild({ code: 1, stderr }) as never);
    const warn = jest.spyOn(asInternal(service).logger, 'warn').mockImplementation(() => undefined);

    await expect(asInternal(service).installRuntimeDependencies()).rejects.toThrow();
    const logged = String(warn.mock.calls[0][0]);
    expect(logged).toContain('npm ERR! code E404');
    expect(logged).toContain('A complete log of this run');
    expect(logged.length).toBeLessThan(5000);
  });

  it('aborts npm ci on application shutdown', async () => {
    fs.writeFileSync(path.join(tmpRoot, 'package-lock.json'), '{}');
    const child = Object.assign(new EventEmitter(), { stderr: fakeStderr() });
    const spawn = jest.spyOn(childProcess, 'spawn').mockReturnValue(child as never);
    jest.spyOn(asInternal(service).logger, 'warn').mockImplementation(() => undefined);

    const install = asInternal(service).installRuntimeDependencies();
    service.beforeApplicationShutdown();

    const { signal } = spawn.mock.calls[0][2] as { signal?: AbortSignal };
    expect(signal?.aborted).toBe(true);
    child.emit(
      'error',
      Object.assign(new Error('The operation was aborted'), { name: 'AbortError' }),
    );
    await expect(install).rejects.toThrow('Bruno runtime dependencies could not be installed');
  });

  it('throws on a spawn error', async () => {
    fs.writeFileSync(path.join(tmpRoot, 'package-lock.json'), '{}');
    jest
      .spyOn(childProcess, 'spawn')
      .mockImplementation(() => fakeChild({ error: new Error('spawn npm ENOENT') }) as never);
    await expect(asInternal(service).installRuntimeDependencies()).rejects.toThrow(
      'Bruno runtime dependencies could not be installed',
    );
  });

  it('points brunoCliPath at the CLI installed from the artifact lockfile', () => {
    expect(service.brunoCliPath).toBe(
      path.join(tmpRoot, 'node_modules', '@usebruno', 'cli', 'bin', 'bru.js'),
    );
  });
});

// ---------------------------------------------------------------------------
// Combined artifact and collections
// ---------------------------------------------------------------------------

describe('ArtifactService: combined artifact and collections', () => {
  const fakeZip = makeZipBuffer();
  const correctHash = sha256(fakeZip);
  let svc: ArtifactService;
  let tmpRoot: string;

  const zipResponse = () => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(fakeZip).buffer,
  });
  const metadataResponse = (extra: object = {}) => ({
    ok: true,
    json: async () => ({ zipFileName: 'certification-v2.2.0.zip', sha256: correctHash, ...extra }),
  });
  const fetchedUrls = () => (global.fetch as jest.Mock).mock.calls.map(([url]) => String(url));

  beforeEach(() => {
    Object.assign(process.env, {
      ...VALID_ENV,
      CERT_BRUNO_SRC_REF: 'v2.2.0',
      CERT_BRUNO_SRC_CHECKSUM: correctHash,
    });
    svc = new ArtifactService();
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'artifact-collections-'));
    asInternal(svc).runtimeRoot = tmpRoot;
  });

  afterEach(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('requests certification-<ref>.metadata.json first', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(metadataResponse())
      .mockResolvedValueOnce(zipResponse());

    await asInternal(svc).downloadArtifact();

    expect(fetchedUrls()[0]).toMatch(/\/v2\.2\.0\/certification-v2\.2\.0\.metadata\.json$/);
  });

  it('falls back to sis-<ref> on 404', async () => {
    asInternal(svc).targetDownloadRef = 'v2.1.0';
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 404 })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ zipFileName: 'sis-v2.1.0.zip', sha256: correctHash }),
      })
      .mockResolvedValueOnce(zipResponse());

    const result = await asInternal(svc).downloadArtifact();

    expect(result).toBeInstanceOf(Buffer);
    const urls = fetchedUrls();
    expect(urls[1]).toMatch(/\/sis-v2\.1\.0\.metadata\.json$/);
    expect(urls[2]).toMatch(/\/v2\.1\.0\/sis-v2\.1\.0\.zip$/);
  });

  it('does not fall back on 500', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce({ ok: false, status: 500 });

    await expect(asInternal(svc).downloadArtifact()).rejects.toThrow(/HTTP 500/);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('reports both URLs when the fallback also fails', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 404 })
      .mockResolvedValueOnce({ ok: false, status: 404 });

    await expect(asInternal(svc).downloadArtifact()).rejects.toThrow(
      /certification-v2\.2\.0\.metadata\.json[\s\S]*sis-v2\.2\.0\.metadata\.json/,
    );
  });

  it('persists metadata.collections', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(metadataResponse({ collections: ['SIS', 'MTSS'] }))
      .mockResolvedValueOnce(zipResponse());
    jest.spyOn(asInternal(svc), 'extractArtifact').mockImplementation(() => undefined);
    jest.spyOn(asInternal(svc), 'installRuntimeDependencies').mockResolvedValue(undefined);

    await asInternal(svc).ensureRuntime();

    expect(JSON.parse(fs.readFileSync(path.join(tmpRoot, '.collections.json'), 'utf8'))).toEqual([
      'SIS',
      'MTSS',
    ]);
  });

  it('collections defaults to SIS when metadata has none', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(metadataResponse())
      .mockResolvedValueOnce(zipResponse());
    jest.spyOn(asInternal(svc), 'extractArtifact').mockImplementation(() => undefined);
    jest.spyOn(asInternal(svc), 'installRuntimeDependencies').mockResolvedValue(undefined);

    await asInternal(svc).ensureRuntime();

    expect(svc.collections).toEqual([
      { certificationType: 'SIS', root: path.join(tmpRoot, 'SIS') },
    ]);
  });

  const cacheRuntime = () => {
    fs.mkdirSync(path.join(tmpRoot, 'node_modules'));
    fs.writeFileSync(path.join(tmpRoot, '.ref'), 'v2.2.0', 'utf8');
  };

  it('restores the persisted collections when the cached runtime is reused', async () => {
    cacheRuntime();
    fs.writeFileSync(path.join(tmpRoot, '.collections.json'), '["SIS","MTSS"]');
    global.fetch = jest.fn();

    await svc.ensureRuntimeReady();

    expect(global.fetch).not.toHaveBeenCalled();
    expect(svc.collections.map((c) => c.certificationType)).toEqual(['SIS', 'MTSS']);
  });

  it('collections defaults to SIS when a cached runtime has no persisted file', async () => {
    cacheRuntime();

    await svc.ensureRuntimeReady();

    expect(svc.collections).toEqual([
      { certificationType: 'SIS', root: path.join(tmpRoot, 'SIS') },
    ]);
  });

  it('keeps the downloaded collections when .collections.json cannot be written', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(metadataResponse({ collections: ['SIS', 'MTSS'] }))
      .mockResolvedValueOnce(zipResponse());
    jest.spyOn(asInternal(svc), 'extractArtifact').mockImplementation(() => undefined);
    jest.spyOn(asInternal(svc), 'installRuntimeDependencies').mockResolvedValue(undefined);
    jest.spyOn(asInternal(svc).logger, 'warn').mockImplementation(() => undefined);
    fs.mkdirSync(path.join(tmpRoot, '.collections.json'));

    await asInternal(svc).ensureRuntime();

    expect(svc.collections.map((c) => c.certificationType)).toEqual(['SIS', 'MTSS']);
  });

  it('skips an unknown collection with a warning', async () => {
    cacheRuntime();
    fs.writeFileSync(path.join(tmpRoot, '.collections.json'), '["SIS","Assessment"]');
    const warn = jest.spyOn(asInternal(svc).logger, 'warn').mockImplementation(() => undefined);

    await svc.ensureRuntimeReady();

    expect(svc.collections).toEqual([
      { certificationType: 'SIS', root: path.join(tmpRoot, 'SIS') },
    ]);
    expect(warn).toHaveBeenCalled();
  });

  it('writes ODS.bru into every collection', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(metadataResponse({ collections: ['SIS', 'MTSS'] }))
      .mockResolvedValueOnce(zipResponse());
    jest.spyOn(asInternal(svc), 'extractArtifact').mockImplementation(() => undefined);
    jest.spyOn(asInternal(svc), 'installRuntimeDependencies').mockResolvedValue(undefined);

    await asInternal(svc).ensureRuntime();

    for (const folder of ['SIS', 'MTSS']) {
      expect(fs.existsSync(path.join(tmpRoot, folder, 'environments', 'ODS.bru'))).toBe(true);
    }
  });

  it('writes ODS.bru into every collection even when .collections.json cannot be written', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(metadataResponse({ collections: ['SIS', 'MTSS'] }))
      .mockResolvedValueOnce(zipResponse());
    jest.spyOn(asInternal(svc), 'extractArtifact').mockImplementation(() => undefined);
    jest.spyOn(asInternal(svc), 'installRuntimeDependencies').mockResolvedValue(undefined);
    fs.mkdirSync(path.join(tmpRoot, '.collections.json'));

    await asInternal(svc).ensureRuntime();

    expect(fs.existsSync(path.join(tmpRoot, 'MTSS', 'environments', 'ODS.bru'))).toBe(true);
  });

  it('treats an empty metadata.collections as absent and warns', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(metadataResponse({ collections: [] }))
      .mockResolvedValueOnce(zipResponse());
    const warn = jest.spyOn(asInternal(svc).logger, 'warn').mockImplementation(() => undefined);
    jest.spyOn(asInternal(svc), 'extractArtifact').mockImplementation(() => undefined);
    jest.spyOn(asInternal(svc), 'installRuntimeDependencies').mockResolvedValue(undefined);

    await asInternal(svc).ensureRuntime();

    expect(JSON.parse(fs.readFileSync(path.join(tmpRoot, '.collections.json'), 'utf8'))).toEqual([
      'SIS',
    ]);
    expect(warn).toHaveBeenCalled();
  });

  it('treats malformed metadata.collections as absent and warns', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(metadataResponse({ collections: 'SIS' }))
      .mockResolvedValueOnce(zipResponse());
    const warn = jest.spyOn(asInternal(svc).logger, 'warn').mockImplementation(() => undefined);
    jest.spyOn(asInternal(svc), 'extractArtifact').mockImplementation(() => undefined);
    jest.spyOn(asInternal(svc), 'installRuntimeDependencies').mockResolvedValue(undefined);

    await asInternal(svc).ensureRuntime();

    expect(JSON.parse(fs.readFileSync(path.join(tmpRoot, '.collections.json'), 'utf8'))).toEqual([
      'SIS',
    ]);
    expect(warn).toHaveBeenCalled();
  });
});
