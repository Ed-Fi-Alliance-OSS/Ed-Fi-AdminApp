import {
  CERT_STEP_LOG_DEFAULT_LIMIT,
  CertificationStepLogEntryDto,
  CertificationStepLogPageDto,
} from '@edanalytics/models';
import { useInfiniteQuery } from '@tanstack/react-query';
import { methods } from '../../api';
import { certificationQueryKeys, certificationTenantUrl } from './useCertificationCatalog';

type UseCertificationStepLogArgs = {
  teamId: number;
  /** The run's tenant; undefined until the run has loaded. */
  edfiTenantId: number | undefined;
  runId: number | undefined;
  scenarioId: number | undefined;
};

const NO_ENTRIES: CertificationStepLogEntryDto[] = [];

/**
 * Paging is by offset and newest first, so an entry written after a page loaded shifts the next
 * page by one and repeats its first row. Keep the first copy of each entry.
 */
const uniqueById = (entries: CertificationStepLogEntryDto[]) => {
  const seen = new Set<number>();
  return entries.filter((entry) => !seen.has(entry.entryId) && !!seen.add(entry.entryId));
};

export const useCertificationStepLog = ({
  teamId,
  edfiTenantId,
  runId,
  scenarioId,
}: UseCertificationStepLogArgs) => {
  const query = useInfiniteQuery({
    queryKey: certificationQueryKeys.stepLog(teamId, runId, scenarioId),
    queryFn: ({ pageParam }) =>
      methods.getOne(
        `${certificationTenantUrl(teamId, edfiTenantId)}/runs/${runId}/step-log`,
        CertificationStepLogPageDto,
        { params: { scenarioId, offset: pageParam, limit: CERT_STEP_LOG_DEFAULT_LIMIT } },
      ),
    initialPageParam: 0,
    getNextPageParam: (lastPage, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.items.length, 0);
      return loaded < lastPage.total ? loaded : undefined;
    },
    enabled: edfiTenantId !== undefined && runId !== undefined && scenarioId !== undefined,
    refetchOnMount: 'always',
  });

  return {
    entries: query.data ? uniqueById(query.data.pages.flatMap((page) => page.items)) : NO_ENTRIES,
    hasMore: query.hasNextPage,
    loadMore: () => void query.fetchNextPage(),
    isLoadingMore: query.isFetchingNextPage,
    isLoading: query.isLoading,
    isError: query.isError,
  };
};
