import { Button, ButtonGroup } from '@chakra-ui/react';
import { PageTemplate } from '@edanalytics/common-ui';
import {
  CertificationRunArtifactDto,
  CertificationRunDto,
  isRunEditable,
} from '@edanalytics/models';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { sbEnvironmentQueries } from '../../api';
import { teamEdfiTenantAuthConfig, useAuthorize, usePrivilegeCacheForConfig } from '../../helpers';
import { usePopBanner } from '../../Layout/FeedbackBanner';
import { myProductsPath } from '../../routes/paths';
import { useCertificationAuth } from '../CertificationV2/CertificationAuthContext';
import { CertificationRunAuditHistory } from '../CertificationV2/CertificationRunAuditHistory';
import { CertificationRunFacts } from '../CertificationV2/CertificationRunFacts';
import { CertificationRunReviewerComments } from '../CertificationV2/CertificationRunReviewerComments';
import { AssessmentsRunStatusBar } from './AssessmentsRunStatusBar';
import { RequiredArtifacts, RequiredArtifactsUnavailable } from './RequiredArtifacts';
import { UploadArtifactModal } from './UploadArtifactModal';
import { downloadRunArtifact, useRunArtifacts } from './useRunArtifacts';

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
  const popBanner = usePopBanner();
  const [uploading, setUploading] = useState<CertificationRunArtifactDto | null>(null);
  const artifactList = useRunArtifacts(teamId, run.edfiTenantId, run.runId);
  const artifacts = artifactList.data?.artifacts;
  const uploadAuth = teamEdfiTenantAuthConfig(
    run.odsId,
    run.edfiTenantId,
    teamId,
    'team.sb-environment.edfi-tenant.ods.certification:run',
  );
  const canUpload = useAuthorize(uploadAuth);
  const isPermissionUnknown = usePrivilegeCacheForConfig(uploadAuth).some(
    (cache) => cache.isLoading || cache.isError,
  );

  const download = async (artifact: CertificationRunArtifactDto) => {
    try {
      await downloadRunArtifact({
        teamId,
        edfiTenantId: run.edfiTenantId,
        runId: run.runId,
        artifact,
      });
    } catch {
      popBanner({ type: 'Error', title: "The file couldn't be downloaded. Try again." });
    }
  };

  return (
    <PageTemplate title="Assessments">
      <CertificationRunFacts run={run} environmentVersion={environment?.version} />

      <AssessmentsRunStatusBar
        teamId={teamId}
        edfiTenantId={run.edfiTenantId}
        odsId={run.odsId}
        runId={run.runId}
        status={run.status}
        artifacts={artifacts}
      />

      <CertificationRunReviewerComments teamId={teamId} runId={run.runId} />

      {artifacts ? (
        <RequiredArtifacts
          artifacts={artifacts}
          isEditable={isRunEditable(run.status)}
          canUpload={canUpload}
          isPermissionUnknown={isPermissionUnknown}
          onUpload={setUploading}
          onDownload={download}
        />
      ) : (
        <RequiredArtifactsUnavailable
          isError={artifactList.isError}
          onRetry={artifactList.refetch}
        />
      )}

      <UploadArtifactModal
        teamId={teamId}
        edfiTenantId={run.edfiTenantId}
        runId={run.runId}
        artifact={uploading}
        maxFileMb={artifactList.data?.maxFileMb ?? 0}
        onClose={() => setUploading(null)}
      />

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
