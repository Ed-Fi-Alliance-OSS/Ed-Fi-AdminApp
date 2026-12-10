import 'reflect-metadata';
import { ChakraProvider } from '@chakra-ui/react';
import { CertRunStatus } from '@edanalytics/models';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useCanSeeCertification } from '../MyProducts/useCanSeeCertification';
import { CertificationRunWithdrawAction } from './CertificationRunWithdrawAction';
import { useWithdrawCertificationRun } from './useWithdrawCertificationRun';

jest.mock('../../api', () => ({ methods: {} }));
jest.mock('../../api-v2/apiClient', () => ({ apiClient: {} }));
jest.mock('../MyProducts/useCanSeeCertification', () => ({ useCanSeeCertification: jest.fn() }));
jest.mock('./useWithdrawCertificationRun', () => ({ useWithdrawCertificationRun: jest.fn() }));
const mockPopBanner = jest.fn();
jest.mock('../../Layout/FeedbackBanner', () => ({ usePopBanner: () => mockPopBanner }));

describe('CertificationRunWithdrawAction', () => {
  let mutateAsync: jest.Mock;

  const action = (status: CertRunStatus = 'DRAFT') => (
    <ChakraProvider>
      <CertificationRunWithdrawAction teamId={2} edfiTenantId={10} runId={7} status={status} />
    </ChakraProvider>
  );
  const open = () => fireEvent.click(screen.getByRole('button', { name: 'Withdraw' }));
  const confirmButton = () =>
    screen.getAllByRole('button', { name: 'Withdraw' }).at(-1) as HTMLButtonElement;
  const typeReason = (value: string) =>
    fireEvent.change(screen.getByLabelText(/^Reason/), { target: { value } });

  beforeEach(() => {
    jest.clearAllMocks();
    mutateAsync = jest.fn().mockResolvedValue({ runId: 7, status: 'WITHDRAWN' });
    (useWithdrawCertificationRun as jest.Mock).mockImplementation(() => ({
      mutateAsync,
      isPending: false,
    }));
    (useCanSeeCertification as jest.Mock).mockReturnValue({ canRun: true });
  });

  it.each(['DRAFT', 'CHANGES_REQUESTED'] as const)('shows Withdraw for a %s run', (status) => {
    render(action(status));
    expect(screen.getByRole('button', { name: 'Withdraw' })).toBeTruthy();
  });

  it.each(['READY_FOR_REVIEW', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'WITHDRAWN'] as const)(
    'shows nothing for a %s run',
    (status) => {
      render(action(status));
      expect(screen.queryByRole('button', { name: 'Withdraw' })).toBeNull();
    },
  );

  it('shows nothing without certification:run', () => {
    (useCanSeeCertification as jest.Mock).mockReturnValue({ canRun: false });
    render(action());
    expect(screen.queryByRole('button', { name: 'Withdraw' })).toBeNull();
  });

  it.each(['', '   '])('disables Confirm for the reason %j', (reason) => {
    render(action());
    open();
    typeReason(reason);
    expect(confirmButton().disabled).toBe(true);
  });

  it('enables Confirm once there is a reason', () => {
    render(action());
    open();
    typeReason('stuck on old catalog');
    expect(confirmButton().disabled).toBe(false);
  });

  it('posts once with the reason when Confirm is clicked twice, then closes and says so', async () => {
    render(action());
    open();
    typeReason('stuck on old catalog');
    fireEvent.click(confirmButton());
    fireEvent.click(confirmButton());

    await waitFor(() => expect(mockPopBanner).toHaveBeenCalled());
    expect(mutateAsync).toHaveBeenCalledTimes(1);
    expect(mutateAsync).toHaveBeenCalledWith({
      teamId: 2,
      edfiTenantId: 10,
      runId: 7,
      reason: 'stuck on old catalog',
    });
    expect(mockPopBanner).toHaveBeenCalledWith({
      type: 'Success',
      title: 'Run withdrawn',
      message: 'You can request a new run for this data store.',
    });
    await waitFor(() => expect(screen.queryByText('Withdraw this run?')).toBeNull());
  });

  it('stays open and shows the message when the API refuses', async () => {
    mutateAsync.mockRejectedValue({
      statusCode: 409,
      message: 'This run can no longer be withdrawn.',
    });
    render(action());
    open();
    typeReason('stuck on old catalog');
    fireEvent.click(confirmButton());

    expect(await screen.findByText('This run can no longer be withdrawn.')).toBeTruthy();
    expect(screen.getByText('Withdraw this run?')).toBeTruthy();
    expect(mockPopBanner).not.toHaveBeenCalled();
  });
});
