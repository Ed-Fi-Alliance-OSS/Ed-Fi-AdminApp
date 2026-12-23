import 'reflect-metadata';
import { ChakraProvider } from '@chakra-ui/react';
import { CertificationStepLogEntryDto } from '@edanalytics/models';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { CertificationStepLog } from './CertificationStepLog';
import { useCertificationStepLog } from './useCertificationStepLog';

jest.mock('../../api', () => ({ methods: {} }));
jest.mock('./useCertificationStepLog', () => ({ useCertificationStepLog: jest.fn() }));

const RAN_AT = '2026-11-20T15:30:00.000Z';
const DATE = new Date(RAN_AT).toLocaleString(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

const entry = (over: Partial<CertificationStepLogEntryDto>): CertificationStepLogEntryDto => ({
  entryId: 1,
  stepId: 4,
  stepName: 'Create school',
  status: 'success',
  responseStatus: 201,
  ranAt: RAN_AT,
  ranBy: 'Ann Vendor',
  ...over,
});

const loadMore = jest.fn();
const renderCard = (state: Partial<ReturnType<typeof useCertificationStepLog>> = {}) => {
  (useCertificationStepLog as jest.Mock).mockReturnValue({
    entries: [],
    hasMore: false,
    loadMore,
    isLoadingMore: false,
    isLoading: false,
    isError: false,
    ...state,
  });
  return render(
    <ChakraProvider>
      <CertificationStepLog teamId={2} edfiTenantId={3} runId={7} scenarioId={20} />
    </ChakraProvider>,
  );
};

// The table's rows without its header row.
const dataRows = () => screen.getAllByRole('row').slice(1);

describe('CertificationStepLog', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows a "Step log" heading and one row per entry', () => {
    renderCard({
      entries: [
        entry({}),
        entry({
          entryId: 2,
          stepName: 'Delete school',
          status: 'failed',
          responseStatus: 500,
        }),
      ],
    });

    expect(screen.getByRole('heading', { level: 2, name: /Step log/ })).toBeTruthy();
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['Date', 'Step', 'Result', 'Run by']);
    const rows = dataRows();
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain(DATE);
    expect(rows[0].textContent).toContain('Create school');
    expect(rows[0].textContent).toContain('Successful');
    expect(rows[0].textContent).toContain('Ann Vendor');
    expect(rows[1].textContent).toContain('Delete school');
    expect(rows[1].textContent).toContain('Failed');
    expect(within(rows[0]).getByText(DATE).getAttribute('datetime')).toBe(RAN_AT);
  });

  it('shows an unreachable step as Environment unreachable', () => {
    renderCard({
      entries: [entry({ status: 'unreachable', responseStatus: null })],
    });

    expect(dataRows()[0].textContent).toContain('Environment unreachable');
  });

  it('collapses when the heading is clicked', async () => {
    renderCard({ entries: [entry({})] });
    const toggle = screen.getByRole('button', { name: /Step log/ });

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await waitFor(() => expect(screen.queryByRole('table')).toBeNull());
  });

  it('shows an empty message with no entries', () => {
    renderCard();

    expect(screen.getByText('No step has run yet.')).toBeTruthy();
  });

  it('shows a loading message while the first page loads', () => {
    renderCard({ isLoading: true });

    expect(screen.getByText('Loading step log…')).toBeTruthy();
    expect(screen.queryByText('No step has run yet.')).toBeNull();
  });

  it('shows an error message when the read fails', () => {
    renderCard({ isError: true });

    expect(screen.getByText("The step log couldn't be loaded.")).toBeTruthy();
    expect(screen.queryByText('No step has run yet.')).toBeNull();
  });

  it('keeps the loaded rows when a refetch fails', () => {
    renderCard({ entries: [entry({})], isError: true });

    expect(dataRows()).toHaveLength(1);
    expect(screen.queryByText("The step log couldn't be loaded.")).toBeNull();
  });

  it('shows "Show more" only while there are more entries, and loads the next page', () => {
    const { unmount } = renderCard({ entries: [entry({})], hasMore: false });
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
    unmount();

    renderCard({ entries: [entry({})], hasMore: true });
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(loadMore).toHaveBeenCalledTimes(1);
  });
});
