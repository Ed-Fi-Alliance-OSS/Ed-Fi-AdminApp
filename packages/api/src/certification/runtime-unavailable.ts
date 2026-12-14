import { ServiceUnavailableException } from '@nestjs/common';
import { Response } from 'express';
import { ArtifactRuntimeState } from './artifact/artifact.service';

const RETRY_AFTER_SECONDS = '30';

export const CERT_RUNTIME_MESSAGES = {
  loading: 'Certification is still loading its test scenarios. Try again in a minute.',
  failed:
    "Certification isn't available because its test scenarios couldn't be downloaded or verified. Ask an administrator to check the API logs.",
};

export class CertificationRuntimeFailedException extends ServiceUnavailableException {
  constructor() {
    super(CERT_RUNTIME_MESSAGES.failed);
  }
}

export function runtimeUnavailableError(state: ArtifactRuntimeState): ServiceUnavailableException {
  if (state === 'failed') return new CertificationRuntimeFailedException();
  return new ServiceUnavailableException(CERT_RUNTIME_MESSAGES.loading);
}

export function setRetryAfterIfRecoverable(error: unknown, res: Pick<Response, 'setHeader'>) {
  if (
    error instanceof ServiceUnavailableException &&
    !(error instanceof CertificationRuntimeFailedException)
  ) {
    res.setHeader('Retry-After', RETRY_AFTER_SECONDS);
  }
}
