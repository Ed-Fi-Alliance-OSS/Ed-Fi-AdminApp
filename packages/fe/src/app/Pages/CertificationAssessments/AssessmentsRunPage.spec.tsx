import 'reflect-metadata';
import { ChakraProvider } from '@chakra-ui/react';
import { CertificationRunDto, CERT_RUN_STATUS } from '@edanalytics/models';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useQuery } from '@tanstack/react-query';
import { sbEnvironmentQueries } from '../../api';
import { useCertificationAuth } from '../CertificationV2/CertificationAuthContext';
import { useCanSeeCertification } from '../MyProducts/useCanSeeCertification';
import { AssessmentsRunPage } from './AssessmentsRunPage';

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
  Icons: { Download: () => null },
}));
jest.mock('../../helpers', () => ({
  getOdsTerminology: (version: string | undefined) => ({
    singular: version === 'v3' ? 'Data Store' : 'ODS',
  }),
  useNavContext: jest.fn(),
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
  'The sample data files you need will appear here after you upload your mapping workbook: one for each assessment it names.';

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
    (sbEnvironmentQueries.getOne as jest.Mock).mockReturnValue({ queryKey: ['sb-environment'] });
    (useQuery as jest.Mock).mockReturnValue({ data: { id: 1, version: 'v3' } });
    (useCertificationAuth as jest.Mock).mockReturnValue({ auth: null, clearAuth: jest.fn() });
    (useCanSeeCertification as jest.Mock).mockReturnValue({
      canSee: true,
      canRun: true,
      isLoading: false,
      error: null,
    });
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

  it('lists the one required artifact, the mapping workbook, as Missing', () => {
    render(page());

    const table = screen.getByRole('table', { name: 'Required artifacts' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(1);
    expect(within(rows[0]).getByText('Missing')).toBeTruthy();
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

  it("doesn't show the sample data alert once the run is withdrawn", () => {
    render(page({ status: CERT_RUN_STATUS.WITHDRAWN }));

    expect(screen.queryByText(SAMPLE_DATA_ALERT)).toBeNull();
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
