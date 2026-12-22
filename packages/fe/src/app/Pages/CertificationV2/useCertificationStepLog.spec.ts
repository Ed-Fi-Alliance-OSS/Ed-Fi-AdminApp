import 'reflect-metadata';
import { CertificationStepLogPageDto } from '@edanalytics/models';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { createElement, ReactNode } from 'react';
import { methods } from '../../api';
import { certificationQueryKeys } from './useCertificationCatalog';
import { useCertificationStepLog } from './useCertificationStepLog';

jest.mock('../../api', () => ({ methods: { getOne: jest.fn() } }));

const newClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 5 * 60 * 1000 } } });
const wrapperFor =
  (client: QueryClient) =>
  ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client }, children);

const entry = (entryId: number) => ({
  entryId,
  stepId: 1,
  stepName: 'Step',
  status: 'success',
  responseStatus: 200,
  ranAt: '2026-11-20T15:30:00.000Z',
  ranBy: 'Ann Vendor',
});

const args = { teamId: 2, edfiTenantId: 3, runId: 7, scenarioId: 20 };

describe('useCertificationStepLog', () => {
  beforeEach(() => jest.clearAllMocks());

  it('fetches the first page of the run step log for the scenario', async () => {
    (methods.getOne as jest.Mock).mockResolvedValue({ items: [entry(1)], total: 1 });

    const { result } = renderHook(() => useCertificationStepLog(args), {
      wrapper: wrapperFor(newClient()),
    });

    expect(result.current.entries).toEqual([]);
    await waitFor(() => expect(result.current.entries).toEqual([entry(1)]));
    expect(methods.getOne).toHaveBeenCalledWith(
      'teams/2/edfi-tenants/3/certification/runs/7/step-log',
      CertificationStepLogPageDto,
      { params: { scenarioId: 20, offset: 0, limit: 50 } },
    );
  });

  it('does not fetch without a scenario', () => {
    renderHook(() => useCertificationStepLog({ ...args, scenarioId: undefined }), {
      wrapper: wrapperFor(newClient()),
    });

    expect(methods.getOne).not.toHaveBeenCalled();
  });

  it('lists an entry repeated across pages once', async () => {
    (methods.getOne as jest.Mock)
      .mockResolvedValueOnce({ items: [entry(1), entry(2)], total: 3 })
      .mockResolvedValueOnce({ items: [entry(2), entry(3)], total: 3 });

    const { result } = renderHook(() => useCertificationStepLog(args), {
      wrapper: wrapperFor(newClient()),
    });
    await waitFor(() => expect(result.current.hasMore).toBe(true));

    result.current.loadMore();

    await waitFor(() => expect(result.current.entries.map((e) => e.entryId)).toEqual([1, 2, 3]));
    expect(result.current.hasMore).toBe(false);
  });

  it('keys the cache by scenario', () => {
    expect(certificationQueryKeys.stepLog(2, 7, 20)).not.toEqual(
      certificationQueryKeys.stepLog(2, 7, 21),
    );
  });
});
