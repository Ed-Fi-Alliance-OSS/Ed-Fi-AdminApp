import 'reflect-metadata';
import '@testing-library/jest-dom';
import { ChakraProvider } from '@chakra-ui/react';
import { CERT_ARTIFACT_MESSAGES, CertificationRunArtifactDto } from '@edanalytics/models';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { RequiredArtifacts, RequiredArtifactsUnavailable } from './RequiredArtifacts';

jest.mock('@edanalytics/common-ui', () => ({
  Icons: { Download: () => null, Upload: () => <svg data-testid="upload-icon" /> },
}));
jest.mock('../../api', () => ({ methods: {} }));
jest.mock('../../api-v2/apiClient', () => ({ apiClient: {} }));

const uploaded = {
  status: 'PENDING_VALIDATION',
  uploadedByName: 'Vendor User',
  uploadedAt: new Date(2026, 11, 18, 9, 14).toISOString(),
} as const;
const missing = {
  status: 'MISSING',
  artifactId: null,
  fileName: null,
  uploadedByName: null,
  uploadedAt: null,
} as const;

const workbookMissing: CertificationRunArtifactDto = {
  kind: 'MAPPING_WORKBOOK',
  assessmentName: null,
  ...missing,
};
const workbook: CertificationRunArtifactDto = {
  kind: 'MAPPING_WORKBOOK',
  assessmentName: null,
  artifactId: 11,
  fileName: 'northwind-mapping.xlsx',
  ...uploaded,
};
const ela: CertificationRunArtifactDto = {
  kind: 'SAMPLE_DATA',
  assessmentName: 'ELA Diagnostic',
  artifactId: 12,
  fileName: 'ela-sample.csv',
  ...uploaded,
};
const math: CertificationRunArtifactDto = {
  kind: 'SAMPLE_DATA',
  assessmentName: 'Math Diagnostic',
  ...missing,
};

const ALERT_TEXT =
  'Upload your mapping workbook first. The sample data files you need will appear here after you upload it: one for each assessment it names.';
const UPLOAD_ALL = 'Upload the mapping workbook and every sample data file to validate them.';
const NOT_AVAILABLE = "Validating files isn't available yet.";
const NO_PERMISSION = "You don't have permission to upload files.";

const onUpload = jest.fn();
const onDownload = jest.fn();

const renderArtifacts = (
  artifacts: CertificationRunArtifactDto[],
  props: { isEditable?: boolean; canUpload?: boolean; isPermissionUnknown?: boolean } = {},
) =>
  render(
    <ChakraProvider>
      <RequiredArtifacts
        artifacts={artifacts}
        isEditable
        canUpload
        isPermissionUnknown={false}
        onUpload={onUpload}
        onDownload={onDownload}
        {...props}
      />
    </ChakraProvider>,
  );

const bodyRows = () =>
  within(screen.getByRole('table', { name: 'Required artifacts' }))
    .getAllByRole('row')
    .slice(1);
const button = (name: string) => screen.getByRole('button', { name });
const actionButtons = () => screen.getAllByRole('button', { name: /^(Upload|Replace) / });

describe('RequiredArtifacts', () => {
  beforeEach(() => jest.clearAllMocks());

  it('lists only the missing workbook, with the alert, Upload enabled and Download disabled', () => {
    renderArtifacts([workbookMissing]);

    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Artifact',
      'Status',
      'Uploaded by',
      'Uploaded',
      'Validations',
      'Action',
      'Download',
    ]);
    const rows = bodyRows();
    expect(rows).toHaveLength(1);
    expect(within(rows[0]).getByText('Mapping workbook')).toBeInTheDocument();
    expect(
      within(rows[0]).getByText(
        'Your filled-in Ed-Fi Data Mapping Template (Excel). It names your assessments and says where each field goes in Ed-Fi.',
      ),
    ).toBeInTheDocument();
    expect(within(rows[0]).getByText('Missing')).toBeInTheDocument();
    expect(within(rows[0]).getAllByText('—')).toHaveLength(3);
    expect(screen.getByText(ALERT_TEXT)).toBeInTheDocument();
    expect(button('Upload Mapping workbook')).toBeEnabled();
    expect(button('Download Mapping workbook')).toBeDisabled();
  });

  it('lists the workbook and the samples in order, with what was uploaded', () => {
    renderArtifacts([workbook, ela, math]);

    const rows = bodyRows();
    expect(rows).toHaveLength(3);
    [
      ['Mapping workbook', 'northwind-mapping.xlsx', 'Replace'],
      ['Sample data: ELA Diagnostic', 'ela-sample.csv', 'Replace'],
    ].forEach(([name, fileName, action], index) => {
      const row = within(rows[index]);
      expect(row.getByText(name)).toBeInTheDocument();
      expect(row.getByText(fileName)).toBeInTheDocument();
      expect(row.getByText('Pending validation')).toBeInTheDocument();
      expect(row.getByText('Vendor User')).toBeInTheDocument();
      expect(row.getByText('Dec 18, 2026, 9:14 AM')).toBeInTheDocument();
      expect(row.getByRole('button', { name: `${action} ${name}` }).textContent).toBe(action);
      expect(row.getByRole('button', { name: `Download ${name}` })).toBeEnabled();
    });
    const last = within(rows[2]);
    expect(last.getByText('Sample data: Math Diagnostic')).toBeInTheDocument();
    expect(
      last.getByText('CSV file with the values you sent for this assessment.'),
    ).toBeInTheDocument();
    expect(last.getByText('Missing')).toBeInTheDocument();
    expect(last.getByRole('button', { name: 'Upload Sample data: Math Diagnostic' })).toBeEnabled();
    expect(
      last.getByRole('button', { name: 'Download Sample data: Math Diagnostic' }),
    ).toBeDisabled();
    expect(screen.queryByText(ALERT_TEXT)).not.toBeInTheDocument();
    expect(screen.getAllByTestId('upload-icon')).toHaveLength(3);
  });

  it('keeps Open Validations disabled on each sample data row, and a dash for the workbook', () => {
    renderArtifacts([workbook, ela, math]);

    const rows = bodyRows();
    expect(within(rows[0]).getByText('—')).toBeInTheDocument();
    expect(within(rows[0]).queryByText('Open Validations')).not.toBeInTheDocument();
    expect(button('Open Validations for Sample data: ELA Diagnostic')).toBeDisabled();
    expect(button('Open Validations for Sample data: Math Diagnostic')).toBeDisabled();
  });

  it('passes the file of the row to onUpload and onDownload', () => {
    renderArtifacts([workbook, ela]);

    fireEvent.click(button('Replace Sample data: ELA Diagnostic'));
    fireEvent.click(button('Download Sample data: ELA Diagnostic'));

    expect(onUpload).toHaveBeenCalledWith(ela);
    expect(onDownload).toHaveBeenCalledWith(ela);
  });

  it.each([
    ['a file is missing', [workbook, ela, math], UPLOAD_ALL, NOT_AVAILABLE],
    ['none is missing', [workbook, ela], NOT_AVAILABLE, UPLOAD_ALL],
  ])('keeps Validate Files disabled and says why while %s', (_case, artifacts, shown, absent) => {
    renderArtifacts(artifacts);

    expect(button('Validate Files')).toBeDisabled();
    expect(screen.getByText(shown)).toBeInTheDocument();
    expect(screen.queryByText(absent)).not.toBeInTheDocument();
  });

  it.each(['IN_REVIEW', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'INCOMPLETE', 'SUPERSEDED'])(
    'disables Upload and Replace of a locked (%s) run, keeps Download, and drops the next steps',
    async () => {
      renderArtifacts([workbook, math], { isEditable: false });

      actionButtons().forEach((action) => expect(action).toBeDisabled());
      expect(button('Download Mapping workbook')).toBeEnabled();
      expect(button('Validate Files')).toBeDisabled();
      expect(screen.queryByText(UPLOAD_ALL)).not.toBeInTheDocument();
      expect(screen.queryByText(NOT_AVAILABLE)).not.toBeInTheDocument();
      fireEvent.focus(button('Replace Mapping workbook').parentElement as HTMLElement);
      expect(await screen.findByText(CERT_ARTIFACT_MESSAGES.notEditable)).toBeInTheDocument();
    },
  );

  it("doesn't show the alert of a locked run without a workbook", () => {
    renderArtifacts([workbookMissing], { isEditable: false });

    expect(screen.queryByText(ALERT_TEXT)).not.toBeInTheDocument();
  });

  it('disables Upload and Replace without the permission, says why, and keeps Download', async () => {
    renderArtifacts([workbook, math], { canUpload: false });

    actionButtons().forEach((action) => expect(action).toBeDisabled());
    expect(button('Download Mapping workbook')).toBeEnabled();
    fireEvent.focus(button('Upload Sample data: Math Diagnostic').parentElement as HTMLElement);
    expect(await screen.findByText(NO_PERMISSION)).toBeInTheDocument();
  });

  it('disables Upload without a tooltip while the permission is unknown', () => {
    renderArtifacts([workbook], { canUpload: false, isPermissionUnknown: true });

    const replace = button('Replace Mapping workbook');
    expect(replace).toBeDisabled();
    fireEvent.focus(replace.parentElement as HTMLElement);
    expect(replace.parentElement?.getAttribute('tabindex')).toBeNull();
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });
});

describe('RequiredArtifactsUnavailable', () => {
  const renderUnavailable = (isError: boolean, onRetry = jest.fn()) =>
    render(
      <ChakraProvider>
        <RequiredArtifactsUnavailable isError={isError} onRetry={onRetry} />
      </ChakraProvider>,
    );

  it('says the files are loading, without a table', () => {
    renderUnavailable(false);

    expect(screen.getByText('Loading files…')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('says the files could not be loaded and offers to try again', () => {
    const onRetry = jest.fn();
    renderUnavailable(true, onRetry);

    expect(screen.getByRole('alert')).toHaveTextContent("The files couldn't be loaded.");
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalled();
  });
});
