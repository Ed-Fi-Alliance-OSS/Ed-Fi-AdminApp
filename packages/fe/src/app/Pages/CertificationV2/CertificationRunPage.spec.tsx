import 'reflect-metadata';
import { CertificationRunDto } from '@edanalytics/models';
import { render, screen } from '@testing-library/react';
import { CertificationRunPage } from './CertificationRunPage';
import { useCertificationRun } from './useCertificationRun';

let mockParams: { asId: string; runId: string };
jest.mock('react-router', () => ({ useParams: () => mockParams }));
jest.mock('@edanalytics/common-ui', () => ({
  PageTemplate: ({ title, children }: { title?: React.ReactNode; children: React.ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));
jest.mock('./useCertificationRun', () => ({
  useCertificationRun: jest.fn(),
  toRunId: (value: string | undefined) => Number(value) || undefined,
}));

let mockAssessmentsProps: Record<string, unknown> | undefined;
jest.mock('../CertificationAssessments/AssessmentsRunPage', () => ({
  AssessmentsRunPage: (props: Record<string, unknown>) => {
    mockAssessmentsProps = props;
    return <div data-testid="assessments-page" />;
  },
}));
jest.mock('./CertificationScenariosPage', () => ({
  CertificationScenariosPage: () => <div data-testid="scenarios-page" />,
}));

const runOf = (certificationModel: string) =>
  ({
    runId: 7,
    sbEnvironmentId: 1,
    edfiTenantId: 10,
    odsId: 4,
    certificationModel,
    status: 'DRAFT',
  }) as unknown as CertificationRunDto;

const loadRun = (run: CertificationRunDto | undefined, isPending = false) =>
  (useCertificationRun as jest.Mock).mockReturnValue({ run, isPending });

describe('CertificationRunPage', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    mockAssessmentsProps = undefined;
    mockParams = { asId: '2', runId: '7' };
  });

  it('renders the Assessments page with the team and the run', () => {
    const run = runOf('ASSESSMENTS');
    loadRun(run);
    render(<CertificationRunPage />);

    expect(useCertificationRun).toHaveBeenCalledWith(2, 7);
    expect(mockAssessmentsProps).toEqual({ teamId: 2, run });
    expect(screen.getByTestId('assessments-page')).toBeTruthy();
    expect(screen.queryByTestId('scenarios-page')).toBeNull();
  });

  it.each(['SIS', 'MTSS'])('renders the Scenarios page for a %s run', (certificationModel) => {
    loadRun(runOf(certificationModel));
    render(<CertificationRunPage />);

    expect(screen.getByTestId('scenarios-page')).toBeTruthy();
    expect(screen.queryByTestId('assessments-page')).toBeNull();
  });

  it('shows the title and a loading note while the run loads, and neither page', () => {
    loadRun(undefined, true);
    render(<CertificationRunPage />);

    expect(screen.getByRole('heading', { name: 'Certification run' })).toBeTruthy();
    expect(screen.getByText('Loading...')).toBeTruthy();
    expect(screen.queryByTestId('assessments-page')).toBeNull();
    expect(screen.queryByTestId('scenarios-page')).toBeNull();
  });

  it("renders the Scenarios page, which says the run wasn't found, for an address without a run ID", () => {
    mockParams = { asId: '2', runId: 'abc' };
    loadRun(undefined);
    render(<CertificationRunPage />);

    expect(useCertificationRun).toHaveBeenCalledWith(2, undefined);
    expect(screen.getByTestId('scenarios-page')).toBeTruthy();
    expect(screen.queryByTestId('assessments-page')).toBeNull();
  });
});
