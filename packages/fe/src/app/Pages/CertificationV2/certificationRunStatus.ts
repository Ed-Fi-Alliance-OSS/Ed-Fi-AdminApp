import { CertRunStatus } from '@edanalytics/models';

/** How a run's workflow status reads on the Scenarios page (AC-659). */
export const CERT_RUN_STATUS_LABEL: Record<CertRunStatus, string> = {
  DRAFT: 'Draft',
  READY_FOR_REVIEW: 'Ready for review',
  IN_REVIEW: 'In review',
  CHANGES_REQUESTED: 'Changes requested',
  READY_FOR_REVIEW_WITH_CHANGES: 'Ready for review with new changes',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
};

/** The Chakra color scheme of each status badge. */
export const CERT_RUN_STATUS_COLOR: Record<CertRunStatus, string> = {
  DRAFT: 'gray',
  READY_FOR_REVIEW: 'blue',
  IN_REVIEW: 'purple',
  CHANGES_REQUESTED: 'orange',
  READY_FOR_REVIEW_WITH_CHANGES: 'blue',
  APPROVED: 'green',
  REJECTED: 'red',
  WITHDRAWN: 'gray',
};
