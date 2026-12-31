import 'reflect-metadata';
import { CertificationRunArtifactDto } from '@edanalytics/models';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { createElement, ReactNode } from 'react';
import { apiClient } from '../../api-v2/apiClient';
import { certificationQueryKeys } from '../CertificationV2/useCertificationCatalog';
import { useUploadRunArtifact } from './useUploadRunArtifact';

jest.mock('../../api', () => ({ methods: {} }));
jest.mock('../../api-v2/apiClient', () => ({ apiClient: { put: jest.fn() } }));

const URL_BASE = 'teams/2/edfi-tenants/10/certification/runs/7/artifacts';
const workbook = { kind: 'MAPPING_WORKBOOK', assessmentName: null } as CertificationRunArtifactDto;
const sample = {
  kind: 'SAMPLE_DATA',
  assessmentName: 'ELA Diagnostic',
} as CertificationRunArtifactDto;
const file = new File(['a,b\n1,2'], 'ela.csv');
const updated = { maxFileMb: 5, artifacts: [] };
const put = apiClient.put as jest.Mock;

const setUp = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = jest.spyOn(client, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client }, children);
  const { result } = renderHook(() => useUploadRunArtifact(), { wrapper });
  const upload = (artifact: CertificationRunArtifactDto, confirmedRemovals?: string[]) =>
    act(async () => {
      await result.current
        .mutateAsync({
          teamId: 2,
          edfiTenantId: 10,
          runId: 7,
          artifact,
          file,
          confirmedRemovals,
        })
        .catch(() => undefined);
    });
  return { client, invalidate, upload };
};
const sent = () => {
  const [url, body, ...rest] = put.mock.calls[0];
  expect(rest).toEqual([]);
  return { url, entries: [...(body as FormData).entries()] };
};

describe('useUploadRunArtifact', () => {
  beforeEach(() => jest.resetAllMocks());

  it('puts the workbook as multipart and repeats each confirmed removal', async () => {
    put.mockResolvedValue(updated);

    await setUp().upload(workbook, ['Math Diagnostic', 'Science']);

    expect(sent()).toEqual({
      url: `${URL_BASE}/mapping-workbook`,
      entries: [
        ['file', file],
        ['confirmedRemovals', 'Math Diagnostic'],
        ['confirmedRemovals', 'Science'],
      ],
    });
  });

  it('puts sample data with the name of its assessment', async () => {
    put.mockResolvedValue(updated);

    await setUp().upload(sample);

    expect(sent()).toEqual({
      url: `${URL_BASE}/sample-data`,
      entries: [
        ['file', file],
        ['assessmentName', 'ELA Diagnostic'],
      ],
    });
  });

  it("keeps the new list and refreshes the team's certification data", async () => {
    put.mockResolvedValue(updated);
    const { client, invalidate, upload } = setUp();

    await upload(sample);

    expect(client.getQueryData(certificationQueryKeys.runArtifacts(2, 7))).toEqual(updated);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: certificationQueryKeys.all(2) });
  });

  it.each([
    ['with a message', { statusCode: 409, message: 'Files cannot be changed.' }],
    ['asking to confirm', { title: 'x', data: { sampleDataToDelete: ['Math Diagnostic'] } }],
  ])('refreshes after a 409 %s', async (_case, error) => {
    put.mockRejectedValue(error);
    const { invalidate, upload } = setUp();

    await upload(workbook);

    expect(invalidate).toHaveBeenCalledWith({ queryKey: certificationQueryKeys.all(2) });
  });

  it.each([
    ['a refused file', { title: 'x', data: { problems: ['The file is empty.'] } }],
    ['a lost connection', new Error('Network Error')],
    ["a proxy's HTML answer", '<html>413 Request Entity Too Large</html>'],
  ])('refreshes nothing after %s', async (_case, error) => {
    put.mockRejectedValue(error);
    const { invalidate, upload } = setUp();

    await upload(workbook);

    expect(invalidate).not.toHaveBeenCalled();
  });
});
