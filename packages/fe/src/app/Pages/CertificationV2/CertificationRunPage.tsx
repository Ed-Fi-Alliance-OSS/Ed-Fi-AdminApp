import { Text } from '@chakra-ui/react';
import { PageTemplate } from '@edanalytics/common-ui';
import { CERT_MODEL } from '@edanalytics/models';
import { useParams } from 'react-router';
import { AssessmentsRunPage } from '../CertificationAssessments/AssessmentsRunPage';
import { CertificationScenariosPage } from './CertificationScenariosPage';
import { toRunId, useCertificationRun } from './useCertificationRun';

export const CertificationRunPage = () => {
  const params = useParams();
  const teamId = Number(params.asId);
  const { run, isPending } = useCertificationRun(teamId, toRunId(params.runId));

  if (isPending) {
    return (
      <PageTemplate title="Certification run">
        <Text>Loading...</Text>
      </PageTemplate>
    );
  }
  if (run?.certificationModel === CERT_MODEL.assessments) {
    return <AssessmentsRunPage key={run.runId} teamId={teamId} run={run} />;
  }
  return <CertificationScenariosPage />;
};
