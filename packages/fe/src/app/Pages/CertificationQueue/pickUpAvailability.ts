import {
  CERT_REVIEW_QUEUE_STATUSES,
  CERT_RUN_STATUS,
  CertRunStatus,
  isReviewReadable,
} from '@edanalytics/models';

const VENDOR_WORKING = 'The vendor is still working on this run';

const DISABLED_REASONS: Partial<Record<CertRunStatus, string>> = {
  [CERT_RUN_STATUS.IN_REVIEW]: 'Already picked up',
  [CERT_RUN_STATUS.DRAFT]: VENDOR_WORKING,
  [CERT_RUN_STATUS.CHANGES_REQUESTED]: VENDOR_WORKING,
  [CERT_RUN_STATUS.APPROVED]: 'Already decided',
  [CERT_RUN_STATUS.REJECTED]: 'Already decided',
};

/** Why Pick up is unavailable for a run, or null when the reviewer can pick it up. */
export const pickUpDisabledReason = (status: CertRunStatus, canReview: boolean): string | null => {
  if (!canReview) return 'You need review permission';
  return CERT_REVIEW_QUEUE_STATUSES.includes(status) ? null : (DISABLED_REASONS[status] ?? null);
};

/** Why Open is unavailable for a run, or null when the reviewer can open it. */
export const openDisabledReason = (status: CertRunStatus, canReview: boolean): string | null => {
  if (!canReview) return 'You need review permission';
  return isReviewReadable(status) ? null : VENDOR_WORKING;
};
