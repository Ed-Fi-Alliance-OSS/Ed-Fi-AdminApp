import { Button, ButtonGroup } from '@chakra-ui/react';
import { PageTemplate } from '@edanalytics/common-ui';
import { CertificationRunDto, sendToReviewStatus } from '@edanalytics/models';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { sbEnvironmentQueries } from '../../api';
import { myProductsPath } from '../../routes/paths';
import { useCertificationAuth } from '../CertificationV2/CertificationAuthContext';
import { CertificationRunAuditHistory } from '../CertificationV2/CertificationRunAuditHistory';
import { CertificationRunFacts } from '../CertificationV2/CertificationRunFacts';
import { CertificationRunReviewerComments } from '../CertificationV2/CertificationRunReviewerComments';
import { AssessmentsRunStatusBar } from './AssessmentsRunStatusBar';
import { MAPPING_WORKBOOK, RequiredArtifacts } from './RequiredArtifacts';

export const AssessmentsRunPage = ({
  teamId,
  run,
}: {
  teamId: number;
  run: CertificationRunDto;
}) => {
  const navigate = useNavigate();
  const { clearAuth } = useCertificationAuth();
  const { data: environment } = useQuery(
    sbEnvironmentQueries.getOne({ id: run.sbEnvironmentId, teamId }),
  );
  const isEditable = sendToReviewStatus(run.status) !== null;

  return (
    <PageTemplate title="Assessments">
      <CertificationRunFacts run={run} environmentVersion={environment?.version} />

      <AssessmentsRunStatusBar
        teamId={teamId}
        edfiTenantId={run.edfiTenantId}
        odsId={run.odsId}
        runId={run.runId}
        status={run.status}
      />

      <CertificationRunReviewerComments teamId={teamId} runId={run.runId} />

      <RequiredArtifacts artifacts={[MAPPING_WORKBOOK]} isEditable={isEditable} />

      <CertificationRunAuditHistory teamId={teamId} runId={run.runId} />

      <ButtonGroup mt={4} colorScheme="primary">
        <Button
          variant="ghost"
          type="button"
          onClick={() => {
            // The token is for this run's data store only; it isn't kept after leaving.
            clearAuth();
            navigate(myProductsPath(teamId));
          }}
        >
          Back to My products
        </Button>
      </ButtonGroup>
    </PageTemplate>
  );
};
