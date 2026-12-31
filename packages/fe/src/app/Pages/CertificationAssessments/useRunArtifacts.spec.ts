import 'reflect-metadata';
import { CertificationRunArtifactDto, CertificationRunArtifactsDto } from '@edanalytics/models';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { createElement, ReactNode } from 'react';
import { methods } from '../../api';
import { apiClient } from '../../api-v2/apiClient';
import { certificationQueryKeys } from '../CertificationV2/useCertificationCatalog';
import { artifactName, downloadRunArtifact, useRunArtifacts } from './useRunArtifacts';

jest.mock('../../api', () => ({ methods: { getOne: jest.fn() } }));
jest.mock('../../api-v2/apiClient', () => ({ apiClient: { get: jest.fn() } }));

const newClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 5 * 60 * 1000 } } });
const wrapperFor =
  (client: QueryClient) =>
  ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client }, children);

const URL_BASE = 'teams/2/edfi-tenants/10/certification/runs/7/artifacts';
const list = { maxFileMb: 10, artifacts: [] };
const workbook = {
  kind: 'MAPPING_WORKBOOK',
  assessmentName: null,
  artifactId: 12,
  fileName: 'northwind-mapping.xlsx',
} as CertificationRunArtifactDto;

describe('useRunArtifacts', () => {
  beforeEach(() => jest.clearAllMocks());

  it("reads the run's files", async () => {
    (methods.getOne as jest.Mock).mockResolvedValue(list);

    const { result } = renderHook(() => useRunArtifacts(2, 10, 7), {
      wrapper: wrapperFor(newClient()),
    });

    await waitFor(() => expect(result.current.data).toEqual(list));
    expect(result.current.isError).toBe(false);
    expect(methods.getOne).toHaveBeenCalledWith(URL_BASE, CertificationRunArtifactsDto);
  });

  it('keys the list under the team and the run', () => {
    expect(certificationQueryKeys.runArtifacts(2, 7)).toEqual([
      ...certificationQueryKeys.all(2),
      'run-artifacts',
      7,
    ]);
  });

  it('reads the list again on every mount', async () => {
    (methods.getOne as jest.Mock).mockResolvedValue(list);
    const wrapper = wrapperFor(newClient());
    const first = renderHook(() => useRunArtifacts(2, 10, 7), { wrapper });
    await waitFor(() => expect(first.result.current.data).toEqual(list));
    first.unmount();

    renderHook(() => useRunArtifacts(2, 10, 7), { wrapper });

    await waitFor(() => expect(methods.getOne).toHaveBeenCalledTimes(2));
  });

  it('reports a failed read and reads again on refetch', async () => {
    (methods.getOne as jest.Mock)
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(list);
    const { result } = renderHook(() => useRunArtifacts(2, 10, 7), {
      wrapper: wrapperFor(newClient()),
    });
    await waitFor(() => expect(result.current.isError).toBe(true));

    result.current.refetch();

    await waitFor(() => expect(result.current.data).toEqual(list));
  });
});

describe('artifactName', () => {
  it('names the mapping workbook and each sample data file', () => {
    expect(artifactName(workbook)).toBe('Mapping workbook');
    expect(
      artifactName({
        ...workbook,
        kind: 'SAMPLE_DATA',
        assessmentName: 'ELA Diagnostic',
      }),
    ).toBe('Sample data: ELA Diagnostic');
  });
});

describe('downloadRunArtifact', () => {
  const args = { teamId: 2, edfiTenantId: 10, runId: 7, artifact: workbook };
  const createObjectURL = jest.fn(() => 'blob:file');
  const revokeObjectURL = jest.fn();
  let clicked: { href: string | null; download: string }[];

  beforeEach(() => {
    jest.clearAllMocks();
    clicked = [];
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push({ href: this.getAttribute('href'), download: this.download });
    });
  });

  afterEach(() => jest.restoreAllMocks());

  it('asks for the bytes and saves them under the file name', async () => {
    const blob = new Blob(['x']);
    (apiClient.get as jest.Mock).mockResolvedValue(blob);

    await downloadRunArtifact(args);

    expect(apiClient.get).toHaveBeenCalledWith(`${URL_BASE}/12/file`, { responseType: 'blob' });
    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(clicked).toEqual([{ href: 'blob:file', download: 'northwind-mapping.xlsx' }]);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:file');
    expect(document.querySelector('a')).toBeNull();
  });

  it('saves nothing when the request fails', async () => {
    (apiClient.get as jest.Mock).mockRejectedValue(new Error('boom'));

    await expect(downloadRunArtifact(args)).rejects.toThrow('boom');
    expect(clicked).toEqual([]);
  });
});
