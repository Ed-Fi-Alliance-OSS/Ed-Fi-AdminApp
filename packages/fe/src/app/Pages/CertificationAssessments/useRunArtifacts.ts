import {
  CERT_RUN_ARTIFACT_KIND,
  CERT_RUN_ARTIFACT_STATUS,
  CertificationRunArtifactDto,
  CertificationRunArtifactsDto,
  CertRunArtifactStatus,
} from '@edanalytics/models';
import { useQuery } from '@tanstack/react-query';
import { methods } from '../../api';
import { apiClient } from '../../api-v2/apiClient';
import {
  certificationQueryKeys,
  certificationTenantUrl,
} from '../CertificationV2/useCertificationCatalog';

export const ARTIFACT_STATUS_LABELS: Record<CertRunArtifactStatus, string> = {
  [CERT_RUN_ARTIFACT_STATUS.MISSING]: 'Missing',
  [CERT_RUN_ARTIFACT_STATUS.PENDING_VALIDATION]: 'Pending validation',
};

export const artifactName = ({ kind, assessmentName }: CertificationRunArtifactDto) =>
  kind === CERT_RUN_ARTIFACT_KIND.MAPPING_WORKBOOK
    ? 'Mapping workbook'
    : `Sample data: ${assessmentName}`;

export const artifactsUrl = (teamId: number, edfiTenantId: number, runId: number) =>
  `${certificationTenantUrl(teamId, edfiTenantId)}/runs/${runId}/artifacts`;

export const useRunArtifacts = (teamId: number, edfiTenantId: number, runId: number) => {
  const { data, isError, refetch } = useQuery({
    queryKey: certificationQueryKeys.runArtifacts(teamId, runId),
    queryFn: () =>
      methods.getOne(artifactsUrl(teamId, edfiTenantId, runId), CertificationRunArtifactsDto),
    // A teammate can upload or replace files while this run is cached.
    refetchOnMount: 'always',
  });
  return { data, isError, refetch: () => void refetch() };
};

export const downloadRunArtifact = async ({
  teamId,
  edfiTenantId,
  runId,
  artifact,
}: {
  teamId: number;
  edfiTenantId: number;
  runId: number;
  artifact: CertificationRunArtifactDto;
}) => {
  const blob = (await apiClient.get(
    `${artifactsUrl(teamId, edfiTenantId, runId)}/${artifact.artifactId}/file`,
    { responseType: 'blob' },
  )) as unknown as Blob;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = artifact.fileName ?? '';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
};
