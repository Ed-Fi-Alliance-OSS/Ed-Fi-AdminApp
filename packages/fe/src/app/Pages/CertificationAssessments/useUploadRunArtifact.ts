import {
  ArtifactProblemsData,
  CERT_RUN_ARTIFACT_KIND,
  CertificationRunArtifactDto,
  CertificationRunArtifactsDto,
  SampleDataRemovalData,
} from '@edanalytics/models';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api-v2/apiClient';
import { certificationQueryKeys } from '../CertificationV2/useCertificationCatalog';
import { artifactsUrl } from './useRunArtifacts';

type UploadRunArtifactVariables = {
  teamId: number;
  edfiTenantId: number;
  runId: number;
  artifact: CertificationRunArtifactDto;
  file: File;
  confirmedRemovals?: string[];
};

/** `apiClient` throws the response body, which can be anything, or else axios's own error. */
export const readUploadError = (error: unknown) => {
  const { statusCode, message, data } = (error ?? {}) as {
    statusCode?: number;
    message?: unknown;
    data?: Partial<ArtifactProblemsData & SampleDataRemovalData>;
  };
  return {
    problems: data?.problems,
    sampleDataToDelete: data?.sampleDataToDelete,
    conflictMessage: statusCode === 409 && typeof message === 'string' ? message : undefined,
  };
};

export const useUploadRunArtifact = () => {
  const queryClient = useQueryClient();
  const refresh = (teamId: number) =>
    queryClient.invalidateQueries({ queryKey: certificationQueryKeys.all(teamId) });
  return useMutation({
    // By default an offline request waits, and the popup can't be closed meanwhile.
    networkMode: 'always',
    mutationFn: async ({
      teamId,
      edfiTenantId,
      runId,
      artifact,
      file,
      confirmedRemovals = [],
    }: UploadRunArtifactVariables) => {
      const isWorkbook = artifact.kind === CERT_RUN_ARTIFACT_KIND.MAPPING_WORKBOOK;
      const body = new FormData();
      body.append('file', file);
      if (!isWorkbook) body.append('assessmentName', artifact.assessmentName as string);
      confirmedRemovals.forEach((name) => body.append('confirmedRemovals', name));
      const route = isWorkbook ? 'mapping-workbook' : 'sample-data';
      return (await apiClient.put(
        `${artifactsUrl(teamId, edfiTenantId, runId)}/${route}`,
        body,
      )) as unknown as CertificationRunArtifactsDto;
    },
    onSuccess: (list, { teamId, runId }) => {
      queryClient.setQueryData(certificationQueryKeys.runArtifacts(teamId, runId), list);
      return refresh(teamId);
    },
    // A 409 means the run or its files changed since this page read them.
    onError: (error, { teamId }) => {
      const { sampleDataToDelete, conflictMessage } = readUploadError(error);
      return sampleDataToDelete || conflictMessage ? refresh(teamId) : undefined;
    },
  });
};
