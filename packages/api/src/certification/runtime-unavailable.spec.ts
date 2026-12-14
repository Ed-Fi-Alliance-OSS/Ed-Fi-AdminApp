import {
  CERT_RUNTIME_MESSAGES,
  CertificationRuntimeFailedException,
  runtimeUnavailableError,
} from './runtime-unavailable';

describe('runtimeUnavailableError', () => {
  it('builds the failed 503 for a failed runtime', () => {
    const error = runtimeUnavailableError('failed');
    expect(error).toBeInstanceOf(CertificationRuntimeFailedException);
    expect(error.getStatus()).toBe(503);
    expect(error.message).toBe(CERT_RUNTIME_MESSAGES.failed);
  });

  it.each(['loading', 'ready'] as const)('builds the loading 503 for %s', (state) => {
    const error = runtimeUnavailableError(state);
    expect(error).not.toBeInstanceOf(CertificationRuntimeFailedException);
    expect(error.getStatus()).toBe(503);
    expect(error.message).toBe(CERT_RUNTIME_MESSAGES.loading);
  });
});
