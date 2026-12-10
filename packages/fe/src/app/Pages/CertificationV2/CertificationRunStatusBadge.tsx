import { Badge } from '@chakra-ui/react';
import { CERT_RUN_STATUS_LABELS, CertRunStatus } from '@edanalytics/models';
import { CERT_RUN_STATUS_COLOR } from './certificationRunStatus';

export const CertificationRunStatusBadge = ({ status }: { status: CertRunStatus }) => (
  <Badge colorScheme={CERT_RUN_STATUS_COLOR[status] ?? 'gray'} fontSize="sm" px={2} py={1}>
    {CERT_RUN_STATUS_LABELS[status] ?? status}
  </Badge>
);
