import { Expose, Type } from 'class-transformer';
import { makeSerializer } from '../utils/make-serializer';
import type { CertStepStatus } from './certification-step-run.dto';

export const CERT_STEP_LOG_DEFAULT_LIMIT = 50;
export const CERT_STEP_LOG_MAX_LIMIT = 200;

export class CertificationStepLogEntryDto {
  @Expose()
  entryId: number;

  @Expose()
  stepId: number;

  @Expose()
  stepName: string;

  @Expose()
  status: CertStepStatus;

  /** HTTP status of the Ed-Fi API response; null when the request was never sent. */
  @Expose()
  responseStatus: number | null;

  @Expose()
  ranAt: string;

  @Expose()
  ranBy: string;
}

export class CertificationStepLogPageDto {
  @Expose()
  @Type(() => CertificationStepLogEntryDto)
  items: CertificationStepLogEntryDto[];

  /** How many entries the log has in all, not just in this page. */
  @Expose()
  total: number;
}

export const toCertificationStepLogPageDto = makeSerializer<
  CertificationStepLogPageDto,
  CertificationStepLogPageDto
>(CertificationStepLogPageDto);
