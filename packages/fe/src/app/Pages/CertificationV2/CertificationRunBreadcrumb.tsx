import { CERT_MODEL } from '@edanalytics/models';
import { useParams } from 'react-router';
import { toRunId, useCertificationRun } from './useCertificationRun';

export const CertificationRunBreadcrumb = () => {
  const params = useParams();
  const { run } = useCertificationRun(Number(params.asId), toRunId(params.runId));
  if (!run) return 'Certification run';
  return run.certificationModel === CERT_MODEL.assessments ? 'Assessments' : 'Scenarios';
};
