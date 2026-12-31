import 'reflect-metadata';
import { ChakraProvider } from '@chakra-ui/react';
import {
  CertificationRunArtifactDto,
  CertRunArtifactStatus,
  CertRunStatus,
} from '@edanalytics/models';
import { render, screen } from '@testing-library/react';
import { useCanSeeCertification } from '../MyProducts/useCanSeeCertification';
import { AssessmentsRunStatusBar } from './AssessmentsRunStatusBar';
import { CertificationRunWithdrawAction } from '../CertificationV2/CertificationRunWithdrawAction';

jest.mock('../../api', () => ({ methods: {} }));
jest.mock('../../api-v2/apiClient', () => ({ apiClient: {} }));
jest.mock('../MyProducts/useCanSeeCertification', () => ({ useCanSeeCertification: jest.fn() }));
jest.mock('../CertificationV2/CertificationRunWithdrawAction', () => ({
  CertificationRunWithdrawAction: jest.fn(() => null),
}));

const NOTE_START =
  'Every file must be "Ready" before the run can be sent to review. Not "Ready" yet: ';
const NOT_READY_NOTE = `${NOTE_START}the mapping workbook (Missing).`;

const artifact = (assessmentName: string | null, status: CertRunArtifactStatus) =>
  ({
    kind: assessmentName === null ? 'MAPPING_WORKBOOK' : 'SAMPLE_DATA',
    assessmentName,
    status,
  }) as CertificationRunArtifactDto;
const WITHDRAWN_NOTE =
  'This run was withdrawn. Request a new run to certify this data store again.';
const NO_PERMISSION = "You don't have permission to send runs to review.";

const baseProps = {
  teamId: 2,
  edfiTenantId: 10,
  odsId: 4,
  runId: 7,
  status: 'DRAFT' as CertRunStatus,
  artifacts: [artifact(null, 'MISSING')] as CertificationRunArtifactDto[] | undefined,
};

const permission = (overrides: Partial<ReturnType<typeof useCanSeeCertification>> = {}) => ({
  canSee: true,
  canRun: true,
  isLoading: false,
  error: null,
  ...overrides,
});

const bar = (props: Partial<typeof baseProps> = {}) => (
  <ChakraProvider>
    <AssessmentsRunStatusBar {...baseProps} {...props} />
  </ChakraProvider>
);

const sendButton = () => screen.queryByRole('button', { name: 'Send to Review' });

describe('AssessmentsRunStatusBar', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useCanSeeCertification as jest.Mock).mockReturnValue(permission());
  });

  it.each([
    ['DRAFT', 'Draft'],
    ['CHANGES_REQUESTED', 'Changes requested'],
  ] as const)(
    'shows a %s run with Send to Review disabled and the not-ready note',
    (status, label) => {
      render(bar({ status }));
      expect(screen.getByText(label)).toBeTruthy();
      const button = sendButton() as HTMLButtonElement;
      expect(button).toBeTruthy();
      expect(button.disabled).toBe(true);
      expect(screen.getByText(NOT_READY_NOTE)).toBeTruthy();
      expect(screen.queryByText(WITHDRAWN_NOTE)).toBeNull();
    },
  );

  it('shows a withdrawn run with its note and no Send to Review or not-ready note', () => {
    render(bar({ status: 'WITHDRAWN' }));
    expect(screen.getByText('Withdrawn')).toBeTruthy();
    expect(screen.getByText(WITHDRAWN_NOTE)).toBeTruthy();
    expect(sendButton()).toBeNull();
    expect(screen.queryByText(NOT_READY_NOTE)).toBeNull();
  });

  it('shows an in-review run with its status only', () => {
    render(bar({ status: 'IN_REVIEW' }));
    expect(screen.getByText('In review')).toBeTruthy();
    expect(sendButton()).toBeNull();
    expect(screen.queryByText(NOT_READY_NOTE)).toBeNull();
    expect(screen.queryByText(WITHDRAWN_NOTE)).toBeNull();
  });

  it('hides Send to Review from a user who may not run certification, and says why', () => {
    (useCanSeeCertification as jest.Mock).mockReturnValue(permission({ canRun: false }));
    render(bar());
    expect(sendButton()).toBeNull();
    expect(screen.getByText(NO_PERMISSION)).toBeTruthy();
    expect(screen.getByText(NOT_READY_NOTE)).toBeTruthy();
  });

  it.each([
    ['loading', { isLoading: true, error: null }],
    ['failed', { isLoading: false, error: new Error('x') }],
  ])("doesn't claim a missing permission while the permission check is %s", (_label, state) => {
    (useCanSeeCertification as jest.Mock).mockReturnValue(permission({ canRun: false, ...state }));
    render(bar());
    expect(screen.queryByText(NO_PERMISSION)).toBeNull();
  });

  it('names every file with its status in the note', () => {
    render(
      bar({
        artifacts: [
          artifact(null, 'PENDING_VALIDATION'),
          artifact('ELA Diagnostic', 'PENDING_VALIDATION'),
          artifact('Math Diagnostic', 'MISSING'),
        ],
      }),
    );
    expect(
      screen.getByText(
        `${NOTE_START}the mapping workbook (Pending validation), the ELA Diagnostic sample data (Pending validation) and the Math Diagnostic sample data (Missing).`,
      ),
    ).toBeTruthy();
  });

  it('shows no note while the files are unknown', () => {
    render(bar({ artifacts: undefined }));
    expect(screen.queryByText(/Every file must be/)).toBeNull();
    expect(sendButton()).toBeTruthy();
  });

  it('passes all five run props to the withdraw action', () => {
    render(bar({ status: 'DRAFT' }));
    const withdrawProps = (CertificationRunWithdrawAction as jest.Mock).mock.calls[0][0];
    expect(withdrawProps).toEqual({
      teamId: 2,
      edfiTenantId: 10,
      odsId: 4,
      runId: 7,
      status: 'DRAFT',
    });
  });

  it.each(['DRAFT', 'WITHDRAWN'] as const)(
    'shows no scenario or step wording for a %s run',
    (status) => {
      const { container } = render(bar({ status }));
      expect(container.textContent).not.toMatch(/scenario/i);
      expect(container.textContent).not.toMatch(/step/i);
    },
  );
});
