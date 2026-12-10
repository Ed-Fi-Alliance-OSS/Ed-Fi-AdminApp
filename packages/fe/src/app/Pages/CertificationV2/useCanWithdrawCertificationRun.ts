import { canTransitionRun, CERT_RUN_STATUS, CertRunStatus } from '@edanalytics/models';
import { useCanSeeCertification } from '../MyProducts/useCanSeeCertification';

export const useCanWithdrawCertificationRun = (
  teamId: number,
  status: CertRunStatus | undefined,
): boolean => {
  const { canRun } = useCanSeeCertification(teamId);
  return canRun && status !== undefined && canTransitionRun(status, CERT_RUN_STATUS.WITHDRAWN);
};
