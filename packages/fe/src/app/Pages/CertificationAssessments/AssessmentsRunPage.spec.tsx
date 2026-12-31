import 'reflect-metadata';
import { ChakraProvider } from '@chakra-ui/react';
import {
  CERT_ARTIFACT_MESSAGES,
  CERT_RUN_STATUS,
  CertificationRunDto,
  CertRunStatus,
} from '@edanalytics/models';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useQuery } from '@tanstack/react-query';
import { sbEnvironmentQueries } from '../../api';
import { useAuthorize, usePrivilegeCacheForConfig } from '../../helpers';
import { useCertificationAuth } from '../CertificationV2/CertificationAuthContext';
import { useCanSeeCertification } from '../MyProducts/useCanSeeCertification';
import { AssessmentsRunPage } from './AssessmentsRunPage';
import { downloadRunArtifact, useRunArtifacts } from './useRunArtifacts';

const mockNavigate = jest.fn();
jest.mock('react-router', () => ({ useNavigate: () => mockNavigate }));
jest.mock('@tanstack/react-query', () => ({ useQuery: jest.fn() }));
jest.mock('@edanalytics/common-ui', () => ({
  PageTemplate: ({ title, children }: { title?: React.ReactNode; children: React.ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
  Icons: { Download: () => null, Upload: () => null },
}));
jest.mock('../../helpers', () => ({
  getOdsTerminology: (version: string | undefined) => ({
    singular: version === 'v3' ? 'Data Store' : 'ODS',
  }),
  useNavContext: jest.fn(),
  useAuthorize: jest.fn(),
  usePrivilegeCacheForConfig: jest.fn(),
  teamEdfiTenantAuthConfig: (...args: unknown[]) => args,
}));
const mockPopBanner = jest.fn();
jest.mock('../../Layout/FeedbackBanner', () => ({ usePopBanner: () => mockPopBanner }));
jest.mock('./useRunArtifacts', () => ({
  ...jest.requireActual('./useRunArtifacts'),
  useRunArtifacts: jest.fn(),
  downloadRunArtifact: jest.fn(),
}));
jest.mock('../../api', () => ({
  methods: {},
  sbEnvironmentQueries: { getOne: jest.fn() },
}));
jest.mock('../../api-v2/apiClient', () => ({ apiClient: {} }));
jest.mock('../CertificationV2/CertificationAuthContext', () => ({
  useCertificationAuth: jest.fn(),
}));
jest.mock('../MyProducts/useCanSeeCertification', () => ({ useCanSeeCertification: jest.fn() }));
jest.mock('../CertificationV2/CertificationRunWithdrawAction', () => ({
  CertificationRunWithdrawAction: () => null,
}));

let mockUploadModalProps: Record<string, unknown> | undefined;
jest.mock('./UploadArtifactModal', () => ({
  UploadArtifactModal: (props: Record<string, unknown>) => {
    mockUploadModalProps = props;
    return null;
  },
}));

let mockReviewerCommentsProps: Record<string, unknown> | undefined;
jest.mock('../CertificationV2/CertificationRunReviewerComments', () => ({
  CertificationRunReviewerComments: (props: Record<string, unknown>) => {
    mockReviewerCommentsProps = props;
    return <div data-testid="reviewer-comments" />;
  },
}));

let mockAuditHistoryProps: Record<string, unknown> | undefined;
jest.mock('../CertificationV2/CertificationRunAuditHistory', () => ({
  CertificationRunAuditHistory: (props: Record<string, unknown>) => {
    mockAuditHistoryProps = props;
    return <div data-testid="audit-history" />;
  },
}));

const SAMPLE_DATA_ALERT =
  'Upload your mapping workbook first. The sample data files you need will appear here after you upload it: one for each assessment it names.';

const missingWorkbook = {
  kind: 'MAPPING_WORKBOOK',
  assessmentName: null,
  status: 'MISSING',
  artifactId: null,
  fileName: null,
  uploadedByName: null,
  uploadedAt: null,
};
const uploadedWorkbook = {
  ...missingWorkbook,
  status: 'PENDING_VALIDATION',
  artifactId: 12,
  fileName: 'northwind-mapping.xlsx',
};
const refetch = jest.fn();
const mockArtifacts = (artifacts: object[] | undefined, isError = false) =>
  (useRunArtifacts as jest.Mock).mockReturnValue({
    data: artifacts && { maxFileMb: 10, artifacts },
    isError,
    refetch,
  });
const uploadedSample = {
  ...uploadedWorkbook,
  kind: 'SAMPLE_DATA',
  assessmentName: 'ELA Diagnostic',
  artifactId: 13,
  fileName: 'ela-sample.csv',
};
const VALIDATE_TEXT = /to validate them|Validating files/;
const EDITABLE_STATUSES: CertRunStatus[] = [
  CERT_RUN_STATUS.DRAFT,
  CERT_RUN_STATUS.CHANGES_REQUESTED,
];
const LOCKED_STATUSES = Object.values(CERT_RUN_STATUS).filter(
  (status) => !EDITABLE_STATUSES.includes(status),
);
const actionButtons = () =>
  screen.getAllByRole('button', { name: /^(Upload|Replace) / }) as HTMLButtonElement[];
const settledCache = { isLoading: false, isError: false };
const uploadButton = () => screen.getByRole('button', { name: /^(Upload|Replace) / });

const run = {
  runId: 7,
  sbEnvironmentId: 1,
  edfiTenantId: 10,
  odsId: 4,
  environmentName: 'Env One',
  tenantName: 'Tenant One',
  dataStoreName: 'EdFi_Ods_255901',
  certificationModel: 'ASSESSMENTS',
  status: CERT_RUN_STATUS.DRAFT,
  canExecuteSteps: false,
  catalogVersionId: null,
  dataStandardVersion: null,
} as CertificationRunDto;

const page = (overrides: Partial<CertificationRunDto> = {}) => (
  <ChakraProvider>
    <AssessmentsRunPage teamId={2} run={{ ...run, ...overrides }} />
  </ChakraProvider>
);

describe('AssessmentsRunPage', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    mockReviewerCommentsProps = undefined;
    mockAuditHistoryProps = undefined;
    mockUploadModalProps = undefined;
    (sbEnvironmentQueries.getOne as jest.Mock).mockReturnValue({ queryKey: ['sb-environment'] });
    (useQuery as jest.Mock).mockReturnValue({ data: { id: 1, version: 'v3' } });
    (useCertificationAuth as jest.Mock).mockReturnValue({ auth: null, clearAuth: jest.fn() });
    (useCanSeeCertification as jest.Mock).mockReturnValue({
      canSee: true,
      canRun: true,
      isLoading: false,
      error: null,
    });
    (useAuthorize as jest.Mock).mockReturnValue(true);
    (usePrivilegeCacheForConfig as jest.Mock).mockReturnValue([settledCache]);
    mockArtifacts([missingWorkbook]);
  });

  it('shows the Assessments heading and the run facts', () => {
    render(page());

    expect(screen.getByRole('heading', { name: 'Assessments' })).toBeTruthy();
    expect(screen.getByText('Env One')).toBeTruthy();
    expect(screen.getByText('Tenant One')).toBeTruthy();
    expect(screen.getByText('EdFi_Ods_255901')).toBeTruthy();
    const facts = screen.getByRole('group', { name: 'Certification run' });
    expect(within(facts).getByText('Assessments')).toBeTruthy();
    expect(screen.getByText('Draft')).toBeTruthy();
  });

  it('reads the environment of the run for its version', () => {
    render(page());

    expect(sbEnvironmentQueries.getOne).toHaveBeenCalledWith({ id: 1, teamId: 2 });
    expect(useQuery).toHaveBeenCalledWith({ queryKey: ['sb-environment'] });
    expect(screen.getByText('Data Store')).toBeTruthy();
  });

  it("lists the run's files and gives them to the status bar", () => {
    render(page());

    const table = screen.getByRole('table', { name: 'Required artifacts' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(1);
    expect(within(rows[0]).getByText('Missing')).toBeTruthy();
    expect(useRunArtifacts).toHaveBeenCalledWith(2, 10, 7);
    expect(screen.getByText(/the mapping workbook \(Missing\)\./)).toBeTruthy();
  });

  it.each([
    ['are loading', false, 'Loading files…'],
    ["couldn't be loaded", true, "The files couldn't be loaded."],
  ])('shows no table of Missing files while the files %s', (_case, isError, text) => {
    mockArtifacts(undefined, isError);
    render(page());

    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByRole('table', { name: 'Required artifacts' })).toBeNull();
    expect(screen.queryByText('Missing')).toBeNull();
    expect(screen.queryByText(/Every file must be/)).toBeNull();
  });

  it('reads the files again on Try again', () => {
    mockArtifacts(undefined, true);
    render(page());

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(refetch).toHaveBeenCalled();
  });

  it('keeps the files on screen when only a later read fails', () => {
    mockArtifacts([uploadedWorkbook], true);
    render(page());

    expect(screen.getByRole('table', { name: 'Required artifacts' })).toBeTruthy();
    expect(screen.queryByText("The files couldn't be loaded.")).toBeNull();
  });

  it("checks certification:run on the run's own data store", () => {
    render(page());

    const config = [4, 10, 2, 'team.sb-environment.edfi-tenant.ods.certification:run'];
    expect(useAuthorize).toHaveBeenCalledWith(config);
    expect(usePrivilegeCacheForConfig).toHaveBeenCalledWith(config);
    expect((uploadButton() as HTMLButtonElement).disabled).toBe(false);
  });

  it.each([
    ['settled without the privilege', settledCache, '0'],
    ['loading', { isLoading: true, isError: false }, null],
    ['failed', { isLoading: false, isError: true }, null],
  ])(
    "disables Upload while the tenant's privilege cache is %s, with a tooltip only once settled",
    (_case, cache, tabIndex) => {
      (useAuthorize as jest.Mock).mockReturnValue(false);
      (usePrivilegeCacheForConfig as jest.Mock).mockReturnValue([cache]);
      render(page());

      const upload = uploadButton() as HTMLButtonElement;
      expect(upload.disabled).toBe(true);
      expect(upload.parentElement?.getAttribute('tabindex') ?? null).toBe(tabIndex);
    },
  );

  it('opens the upload popup for the row, with that artifact until it closes', () => {
    mockArtifacts([uploadedWorkbook]);
    const { rerender } = render(page());
    expect(mockUploadModalProps).toMatchObject({ artifact: null });

    fireEvent.click(uploadButton());
    const opened = { teamId: 2, edfiTenantId: 10, runId: 7, maxFileMb: 10 };
    expect(mockUploadModalProps).toMatchObject({ ...opened, artifact: uploadedWorkbook });

    mockArtifacts([{ ...uploadedWorkbook, fileName: 'from-a-teammate.xlsx' }]);
    rerender(page({ status: CERT_RUN_STATUS.IN_REVIEW }));
    expect(mockUploadModalProps).toMatchObject({ ...opened, artifact: uploadedWorkbook });

    act(() => (mockUploadModalProps?.['onClose'] as () => void)());
    expect(mockUploadModalProps).toMatchObject({ artifact: null });
  });

  it('saves the file of the row', async () => {
    mockArtifacts([uploadedWorkbook]);
    (downloadRunArtifact as jest.Mock).mockResolvedValue(undefined);
    render(page());

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Download Mapping workbook' }));
    });

    expect(downloadRunArtifact).toHaveBeenCalledWith({
      teamId: 2,
      edfiTenantId: 10,
      runId: 7,
      artifact: uploadedWorkbook,
    });
    expect(mockPopBanner).not.toHaveBeenCalled();
  });

  it('shows a banner when the file cannot be downloaded', async () => {
    mockArtifacts([uploadedWorkbook]);
    (downloadRunArtifact as jest.Mock).mockRejectedValue(new Error('boom'));
    render(page());

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Download Mapping workbook' }));
    });

    expect(mockPopBanner).toHaveBeenCalledWith({
      type: 'Error',
      title: "The file couldn't be downloaded. Try again.",
    });
  });

  it('leaves out the SIS and MTSS controls and any key or secret field', () => {
    render(page());

    expect(screen.queryByText('Domain Filter')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open Scenario' })).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByLabelText(/key|secret/i)).toBeNull();
  });

  it('puts the status bar, reviewer comments, required artifacts, then audit history in order', () => {
    render(page());

    expect(mockReviewerCommentsProps).toEqual({ teamId: 2, runId: 7 });
    expect(mockAuditHistoryProps).toEqual({ teamId: 2, runId: 7 });
    const statusBar = screen.getByTestId('assessments-run-status-bar');
    const comments = screen.getByTestId('reviewer-comments');
    const artifacts = screen.getByRole('table', { name: 'Required artifacts' });
    const audit = screen.getByTestId('audit-history');
    const follows = (earlier: Element, later: Element) =>
      expect(
        earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    follows(statusBar, comments);
    follows(comments, artifacts);
    follows(artifacts, audit);
  });

  it('shows the sample data alert while the run is a Draft', () => {
    render(page());

    expect(screen.getByText(SAMPLE_DATA_ALERT)).toBeTruthy();
  });

  it.each(LOCKED_STATUSES)('locks the files of a %s run and keeps Download', async (status) => {
    mockArtifacts([uploadedWorkbook, uploadedSample]);
    const { unmount } = render(page({ status }));

    const actions = actionButtons();
    expect(actions).toHaveLength(2);
    actions.forEach((action) => expect(action.disabled).toBe(true));
    ['Mapping workbook', 'Sample data: ELA Diagnostic'].forEach((name) => {
      const download = screen.getByRole('button', { name: `Download ${name}` });
      expect((download as HTMLButtonElement).disabled).toBe(false);
    });
    expect(screen.queryByText(VALIDATE_TEXT)).toBeNull();
    fireEvent.focus(actions[0].parentElement as HTMLElement);
    expect(await screen.findByText(CERT_ARTIFACT_MESSAGES.notEditable)).toBeTruthy();
    unmount();

    mockArtifacts([missingWorkbook]);
    render(page({ status }));
    expect(screen.queryByText(SAMPLE_DATA_ALERT)).toBeNull();
  });

  it('lets the files of a run with changes requested be uploaded', () => {
    render(page({ status: CERT_RUN_STATUS.CHANGES_REQUESTED }));

    expect((uploadButton() as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByText(SAMPLE_DATA_ALERT)).toBeTruthy();
    expect(screen.getByText(VALIDATE_TEXT)).toBeTruthy();
  });

  it('goes back to My products and drops the token', () => {
    const clearAuth = jest.fn();
    (useCertificationAuth as jest.Mock).mockReturnValue({ auth: null, clearAuth });
    render(page());

    fireEvent.click(screen.getByRole('button', { name: 'Back to My products' }));

    expect(clearAuth).toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith('/as/2/my-products');
  });
});
