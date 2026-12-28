import { Box, Button, HStack, Text } from '@chakra-ui/react';
import { CERT_RUN_STATUS, CertRunStatus, sendToReviewStatus } from '@edanalytics/models';
import { CertificationRunStatusBadge } from '../CertificationV2/CertificationRunStatusBadge';
import { CertificationRunWithdrawAction } from '../CertificationV2/CertificationRunWithdrawAction';
import { useCanSeeCertification } from '../MyProducts/useCanSeeCertification';

const NOT_READY_NOTE =
  'Every file must be "Ready" before the run can be sent to review. Not "Ready" yet: the mapping workbook (Missing).';
const WITHDRAWN_NOTE =
  'This run was withdrawn. Request a new run to certify this data store again.';

type AssessmentsRunStatusBarProps = {
  teamId: number;
  edfiTenantId: number;
  odsId: number;
  runId: number;
  status: CertRunStatus;
};

export const AssessmentsRunStatusBar = ({
  teamId,
  edfiTenantId,
  odsId,
  runId,
  status,
}: AssessmentsRunStatusBarProps) => {
  const {
    canRun,
    isLoading: isPermissionLoading,
    error: permissionError,
  } = useCanSeeCertification(teamId);
  const isSendable = sendToReviewStatus(status) !== null;
  const isNotAllowed = !canRun && !isPermissionLoading && permissionError == null;

  return (
    <Box mb={4} data-testid="assessments-run-status-bar">
      <HStack spacing={4} wrap="wrap">
        <CertificationRunStatusBadge status={status} />
        {canRun && isSendable && (
          <Button type="button" colorScheme="primary" isDisabled>
            Send to Review
          </Button>
        )}
        <CertificationRunWithdrawAction
          teamId={teamId}
          edfiTenantId={edfiTenantId}
          odsId={odsId}
          runId={runId}
          status={status}
        />
      </HStack>
      {isSendable && (
        <Text mt={2} fontSize="sm" color="gray.600">
          {NOT_READY_NOTE}
        </Text>
      )}
      {status === CERT_RUN_STATUS.WITHDRAWN && (
        <Text mt={2} fontSize="sm" color="gray.600">
          {WITHDRAWN_NOTE}
        </Text>
      )}
      {isNotAllowed && isSendable && (
        <Text mt={2} fontSize="sm" color="gray.600">
          You don't have permission to send runs to review.
        </Text>
      )}
    </Box>
  );
};
