import 'reflect-metadata';
import { ChakraProvider } from '@chakra-ui/react';
import {
  ASSESSMENTS_TEMPLATE,
  CERT_ARTIFACT_MESSAGES,
  CertificationRunArtifactDto,
} from '@edanalytics/models';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { apiClient } from '../../api-v2/apiClient';
import { UploadArtifactModal } from './UploadArtifactModal';

jest.mock('../../api', () => ({ methods: {} }));
jest.mock('../../api-v2/apiClient', () => ({ apiClient: { put: jest.fn() } }));

const put = apiClient.put as jest.Mock;
const workbook = { kind: 'MAPPING_WORKBOOK', assessmentName: null } as CertificationRunArtifactDto;
const sample = {
  kind: 'SAMPLE_DATA',
  assessmentName: 'ELA Diagnostic',
} as CertificationRunArtifactDto;
const fileOf = (name: string, bytes = 10) => new File([new Uint8Array(bytes)], name);
const GENERAL = "The file couldn't be uploaded. Try again.";
const TEST_DATA_WARNING = "Upload test data only. Don't upload real student information.";
const WORKBOOK_ADVICE =
  'Your workbook must follow the Ed-Fi Data Mapping Template. Check "Your workbook needs" above, correct the file and upload it again.';
const refused = (...problems: string[]) => ({
  type: 'Error',
  title: "The file wasn't uploaded.",
  data: { problems },
});
const unconfirmed = (...sampleDataToDelete: string[]) => ({
  type: 'Warning',
  title: 'Sample data will be deleted.',
  data: { sampleDataToDelete },
});
const onClose = jest.fn();

const Harness = ({ maxFileMb }: { maxFileMb: number }) => {
  const [artifact, setArtifact] = useState<CertificationRunArtifactDto | null>(null);
  return (
    <>
      <button type="button" onClick={() => setArtifact(workbook)}>
        open workbook
      </button>
      <button type="button" onClick={() => setArtifact(sample)}>
        open sample
      </button>
      <UploadArtifactModal
        teamId={2}
        edfiTenantId={10}
        runId={7}
        artifact={artifact}
        maxFileMb={maxFileMb}
        onClose={() => {
          onClose();
          setArtifact(null);
        }}
      />
    </>
  );
};

const open = async (which: 'workbook' | 'sample', maxFileMb = 5) => {
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ChakraProvider>
        <Harness maxFileMb={maxFileMb} />
      </ChakraProvider>
    </QueryClientProvider>,
  );
  await user.click(screen.getByRole('button', { name: `open ${which}` }));
  await screen.findByRole('dialog');
  return user;
};

const field = () => screen.getByLabelText('File') as HTMLInputElement;
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
const uploadButton = () => button('Upload');
const describedBy = (element: Element) =>
  (element.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent)
    .join(' | ');
const sentForm = (call: number) => put.mock.calls[call][1] as FormData;
const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

describe('UploadArtifactModal', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    window.scrollTo = jest.fn();
  });
  afterEach(() => onlineManager.setOnline(true));

  it('says what a mapping workbook needs, from the template', async () => {
    await open('workbook', 8);

    const dialog = screen.getByRole('dialog', { name: 'Upload mapping workbook' });
    expect(dialog.textContent).toContain(
      'Your filled-in Ed-Fi Data Mapping Template. Admin App reads which assessments it names, and then asks for the sample data of each one.',
    );
    expect(within(dialog).getByText('Your workbook needs:')).toBeTruthy();
    const items = within(dialog)
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(items).toEqual([
      'an Assessments sheet with an Assessment Type column, listing at least one assessment;',
      'an ElementDefinitions sheet with the columns Assessment Type, Element, Data Type and Ed-Fi ODS/API Element Complete Name.',
    ]);
    Object.entries(ASSESSMENTS_TEMPLATE).forEach(([sheet, columns]) => {
      [sheet, ...columns].forEach((name) => expect(items.join(' ')).toContain(name));
    });
    expect(dialog.textContent).toContain(
      'Other sheets and extra columns are fine. The column names go in the first row of each sheet.',
    );
    expect(describedBy(field())).toContain('Excel only (.xlsx), up to 8 MB.');
    expect(describedBy(field())).toContain('No file chosen');
    expect(within(dialog).getByText('Choose file')).toBeTruthy();
    expect(within(dialog).queryByText(TEST_DATA_WARNING)).toBeNull();
    expect(uploadButton().disabled).toBe(true);
  });

  it('names the assessment of the sample data and warns about real data', async () => {
    await open('sample', 8);

    const dialog = screen.getByRole('dialog', { name: 'Upload sample data: ELA Diagnostic' });
    expect(dialog.textContent).toContain(
      'The values you sent to Ed-Fi for ELA Diagnostic, with a column for each field of your mapping workbook.',
    );
    expect(describedBy(field())).toContain(
      'CSV only (.csv), up to 8 MB. The first row has the column names, followed by at least one row of data.',
    );
    expect(within(dialog).getByText(TEST_DATA_WARNING)).toBeTruthy();
    expect(within(dialog).queryByText('Your workbook needs:')).toBeNull();
  });

  it.each([
    ['workbook', 'map.xls', 10, CERT_ARTIFACT_MESSAGES.workbookType],
    ['sample', 'ela.XLSX', 10, CERT_ARTIFACT_MESSAGES.sampleIsExcel('ela.XLSX')],
    ['sample', 'ela.xls', 10, CERT_ARTIFACT_MESSAGES.sampleIsExcel('ela.xls')],
    ['sample', 'ela.txt', 10, CERT_ARTIFACT_MESSAGES.sampleType],
    ['sample', 'ela.csv', 7549747, 'ela.csv is 7.2 MB. Files can be up to 5 MB.'],
    ['workbook', 'map.xlsx', 7549747, 'map.xlsx is 7.2 MB. Files can be up to 5 MB.'],
  ] as const)('reports a wrong %s file %s at once', async (which, name, bytes, message) => {
    const user = await open(which);

    await user.upload(field(), fileOf(name, bytes));

    expect(screen.getByText(message)).toBeTruthy();
    expect(field().getAttribute('aria-invalid')).toBe('true');
    expect(describedBy(field())).toContain(message);
    expect(uploadButton().disabled).toBe(true);
    expect(put).not.toHaveBeenCalled();
  });

  it.each([
    ['workbook', 'Map.XLSX'],
    ['sample', 'ela.CSV'],
  ] as const)('accepts a %s file of exactly the limit, %s', async (which, name) => {
    const user = await open(which);

    await user.upload(field(), fileOf(name, 5 * 1024 * 1024));

    expect(field().getAttribute('aria-invalid')).toBeNull();
    expect(screen.getByText(name)).toBeTruthy();
    expect(uploadButton().disabled).toBe(false);
  });

  it('closes after sending the chosen file', async () => {
    put.mockResolvedValue({ maxFileMb: 5, artifacts: [] });
    const user = await open('sample');
    const file = fileOf('ela.csv');

    await user.upload(field(), file);
    await user.click(uploadButton());

    await closed();
    expect(put).toHaveBeenCalledTimes(1);
    expect(sentForm(0).get('file')).toBe(file);
    expect(sentForm(0).get('assessmentName')).toBe('ELA Diagnostic');
    expect(document.activeElement).toBe(button('open sample'));
  });

  it("lists the API's problems until another file is chosen", async () => {
    put.mockRejectedValue(refused('No "Assessments" sheet.', 'No "Element" column.'));
    const user = await open('workbook');
    await user.upload(field(), fileOf('iready.xlsx'));
    await user.click(uploadButton());

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText("iready.xlsx wasn't uploaded")).toBeTruthy();
    expect(
      within(alert)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['No "Assessments" sheet.', 'No "Element" column.']);
    expect(within(alert).getByText(WORKBOOK_ADVICE)).toBeTruthy();
    expect(field().getAttribute('aria-invalid')).toBe('true');
    expect(describedBy(field())).toContain("iready.xlsx wasn't uploaded");
    expect(uploadButton().disabled).toBe(true);
    expect(onClose).not.toHaveBeenCalled();

    await user.upload(field(), fileOf('fixed.xlsx'));

    expect(screen.queryByRole('alert')).toBeNull();
    expect(uploadButton().disabled).toBe(false);
  });

  it('shows one problem of sample data without a list or the workbook advice', async () => {
    put.mockRejectedValue(refused('The file has no rows of data.'));
    const user = await open('sample');
    await user.upload(field(), fileOf('ela.csv'));
    await user.click(uploadButton());

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('The file has no rows of data.')).toBeTruthy();
    expect(within(alert).queryByRole('list')).toBeNull();
    expect(within(alert).queryByText(WORKBOOK_ADVICE)).toBeNull();
  });

  it('takes a file with the same name again after a refusal', async () => {
    put.mockRejectedValue(refused('The file is empty.'));
    const user = await open('sample');
    const file = fileOf('ela.csv');
    await user.upload(field(), file);
    await user.click(uploadButton());
    await screen.findByRole('alert');

    await user.upload(field(), file);

    expect(screen.queryByRole('alert')).toBeNull();
    expect(uploadButton().disabled).toBe(false);
  });

  it('asks before sample data is deleted, and sends the same file with the names', async () => {
    put
      .mockRejectedValueOnce(unconfirmed('Math Diagnostic'))
      .mockRejectedValueOnce(unconfirmed('Math Diagnostic', 'Science'))
      .mockResolvedValue({ maxFileMb: 5, artifacts: [] });
    const user = await open('workbook');
    const file = fileOf('new.xlsx');
    await user.upload(field(), file);
    await user.click(uploadButton());

    const dialog = await screen.findByRole('dialog', { name: 'Delete sample data?' });
    expect(dialog.textContent).toContain(
      "The new workbook doesn't list these assessments. If you continue, their sample data will be deleted:",
    );
    const names = () =>
      within(dialog)
        .getAllByRole('listitem')
        .map((item) => item.textContent);
    expect(names()).toEqual(['Math Diagnostic']);
    expect(screen.queryByLabelText('File')).toBeNull();
    const footer = within(dialog)
      .getAllByRole('button')
      .map((item) => item.textContent)
      .filter(Boolean);
    expect(footer).toEqual(['Replace and delete', 'Cancel']);
    await waitFor(() => expect(document.activeElement).toBe(button('Cancel')));
    expect(describedBy(button('Cancel'))).toContain('Delete sample data?');
    expect(describedBy(button('Cancel'))).toContain('Math Diagnostic');

    await user.click(button('Replace and delete'));

    await waitFor(() => expect(names()).toEqual(['Math Diagnostic', 'Science']));
    expect(sentForm(1).get('file')).toBe(file);
    expect(sentForm(1).getAll('confirmedRemovals')).toEqual(['Math Diagnostic']);
    await waitFor(() => expect(document.activeElement).toBe(button('Cancel')));

    await user.click(button('Replace and delete'));

    await closed();
    expect(sentForm(2).get('file')).toBe(file);
    expect(sentForm(2).getAll('confirmedRemovals')).toEqual(['Math Diagnostic', 'Science']);
  });

  it('closes on Cancel of the confirmation without sending, and reopens clean', async () => {
    put.mockRejectedValue(unconfirmed('Math Diagnostic'));
    const user = await open('workbook');
    await user.upload(field(), fileOf('new.xlsx'));
    await user.click(uploadButton());
    await screen.findByRole('dialog', { name: 'Delete sample data?' });

    await user.click(button('Cancel'));

    await closed();
    expect(put).toHaveBeenCalledTimes(1);

    await user.click(button('open workbook'));
    expect(await screen.findByRole('dialog', { name: 'Upload mapping workbook' })).toBeTruthy();
    expect(screen.getByText('No file chosen')).toBeTruthy();
    expect(uploadButton().disabled).toBe(true);
  });

  it('forgets the file and the error of another row', async () => {
    put.mockRejectedValue(refused('The file is empty.'));
    const user = await open('sample');
    await user.upload(field(), fileOf('ela.csv'));
    await user.click(uploadButton());
    await screen.findByRole('alert');
    await user.click(button('Cancel'));
    await closed();

    await user.click(button('open workbook'));

    await screen.findByRole('dialog', { name: 'Upload mapping workbook' });
    expect(screen.getByText('No file chosen')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('returns from the confirmation to the form when the second send fails', async () => {
    put
      .mockRejectedValueOnce(unconfirmed('Math Diagnostic'))
      .mockRejectedValue(new Error('Network Error'));
    const user = await open('workbook');
    await user.upload(field(), fileOf('new.xlsx'));
    await user.click(uploadButton());
    await screen.findByRole('dialog', { name: 'Delete sample data?' });

    await user.click(button('Replace and delete'));

    expect((await screen.findByRole('alert')).textContent).toBe(GENERAL);
    expect(screen.getByText('new.xlsx')).toBeTruthy();
    expect(uploadButton().disabled).toBe(false);
    await waitFor(() => expect(document.activeElement).toBe(field()));

    await user.click(uploadButton());

    await waitFor(() => expect(put).toHaveBeenCalledTimes(3));
    expect(sentForm(2).getAll('confirmedRemovals')).toEqual([]);
  });

  it('shows the message of a 409 that only has one', async () => {
    put.mockRejectedValue({
      statusCode: 409,
      message: CERT_ARTIFACT_MESSAGES.notEditable,
      error: 'Conflict',
    });
    const user = await open('workbook');
    await user.upload(field(), fileOf('new.xlsx'));
    await user.click(uploadButton());

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(CERT_ARTIFACT_MESSAGES.notEditable);
    expect(field().getAttribute('aria-invalid')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each([
    ['a lost connection', new Error('Network Error')],
    ["a proxy's HTML answer", '<html>413 Request Entity Too Large</html>'],
    ['a server error', { statusCode: 500, message: 'An unexpected error occurred.' }],
    [
      'a missing field',
      { type: 'ValidationError', title: 'Invalid submission.', data: { errors: {} } },
    ],
  ])('shows the general message after %s and lets Upload retry', async (_case, error) => {
    put.mockRejectedValue(error);
    const user = await open('sample');
    await user.upload(field(), fileOf('ela.csv'));
    await user.click(uploadButton());

    expect((await screen.findByRole('alert')).textContent).toBe(GENERAL);
    expect(uploadButton().disabled).toBe(false);
  });

  it('fails at once while offline instead of holding the popup', async () => {
    put.mockRejectedValue(new Error('Network Error'));
    const user = await open('sample');
    await user.upload(field(), fileOf('ela.csv'));
    onlineManager.setOnline(false);

    await user.click(uploadButton());

    expect((await screen.findByRole('alert')).textContent).toBe(GENERAL);
  });

  it('cannot be closed or sent twice while the file is being sent', async () => {
    put.mockReturnValue(new Promise(() => undefined));
    const user = await open('sample');
    await user.upload(field(), fileOf('ela.csv'));
    const upload = uploadButton();

    fireEvent.click(upload);
    fireEvent.click(upload);
    await waitFor(() => expect(button('Cancel').disabled).toBe(true));
    await user.keyboard('{Escape}');
    await user.click(button('Close'));

    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(upload.disabled).toBe(true);
    expect(field().disabled).toBe(true);
    expect(put).toHaveBeenCalledTimes(1);
  });
});
