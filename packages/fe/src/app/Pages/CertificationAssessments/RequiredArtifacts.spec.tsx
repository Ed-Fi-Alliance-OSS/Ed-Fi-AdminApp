import 'reflect-metadata';
import '@testing-library/jest-dom';
import { ChakraProvider } from '@chakra-ui/react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MAPPING_WORKBOOK, RequiredArtifact, RequiredArtifacts } from './RequiredArtifacts';

jest.mock('@edanalytics/common-ui', () => ({
  Icons: { Download: () => null },
}));

const renderArtifacts = (artifacts: RequiredArtifact[], isEditable: boolean) =>
  render(
    <ChakraProvider>
      <RequiredArtifacts artifacts={artifacts} isEditable={isEditable} />
    </ChakraProvider>,
  );

const SAMPLE_DATA: RequiredArtifact = {
  name: 'Sample data: ELA Diagnostic',
  description: 'Sample data for the ELA Diagnostic assessment.',
  status: 'MISSING',
};

const ALERT_TEXT =
  'The sample data files you need will appear here after you upload your mapping workbook: one for each assessment it names.';
const TOOLTIP_TEXT = "Uploading files isn't available yet.";
const DESCRIPTION_TEXT =
  'Your filled-in Ed-Fi Data Mapping Template (Excel). It names your assessments and says where each field goes in Ed-Fi.';

describe('RequiredArtifacts', () => {
  describe.each([true, false])('when isEditable is %s', (isEditable) => {
    it('renders the table with its headers and one row for the mapping workbook', () => {
      renderArtifacts([MAPPING_WORKBOOK], isEditable);

      const table = screen.getByRole('table', { name: 'Required artifacts' });
      const headers = within(table)
        .getAllByRole('columnheader')
        .map((header) => header.textContent);
      expect(headers).toEqual([
        'Artifact',
        'Status',
        'Uploaded by',
        'Uploaded',
        'Validations',
        'Action',
        'Download',
      ]);
      expect(within(table).getAllByRole('row')).toHaveLength(2);
    });

    it('shows the mapping workbook row with its description, Missing status and dashes', () => {
      renderArtifacts([MAPPING_WORKBOOK], isEditable);

      const row = screen.getByRole('table', { name: 'Required artifacts' });
      const cells = within(row).getAllByRole('row')[1];
      expect(within(cells).getByText('Mapping workbook')).toBeInTheDocument();
      expect(within(cells).getByText(DESCRIPTION_TEXT)).toBeInTheDocument();
      expect(within(cells).getByText('Missing')).toBeInTheDocument();
      expect(within(cells).getAllByText('—')).toHaveLength(3);
    });

    it('disables Upload, Download and Validate Files', () => {
      renderArtifacts([MAPPING_WORKBOOK], isEditable);

      expect(screen.getByRole('button', { name: 'Upload' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Download Mapping workbook' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Validate Files' })).toBeDisabled();
    });

    it('shows the Upload tooltip when the Upload wrapper receives keyboard focus', async () => {
      renderArtifacts([MAPPING_WORKBOOK], isEditable);

      await userEvent.tab();

      expect(await screen.findByText(TOOLTIP_TEXT)).toBeInTheDocument();
    });

    it('gives two rows for two artifacts', () => {
      renderArtifacts([MAPPING_WORKBOOK, SAMPLE_DATA], isEditable);

      const table = screen.getByRole('table', { name: 'Required artifacts' });
      expect(within(table).getAllByRole('row')).toHaveLength(3);
      expect(screen.getByText('Sample data: ELA Diagnostic')).toBeInTheDocument();
    });
  });

  it('shows the alert and the Validate Files help text when the run is editable', () => {
    renderArtifacts([MAPPING_WORKBOOK], true);

    expect(screen.getByText(ALERT_TEXT)).toBeInTheDocument();
    expect(
      screen.getByText(
        'Files can be validated once the mapping workbook and every sample data file are uploaded.',
      ),
    ).toBeInTheDocument();
  });

  it('hides the alert and the Validate Files help text when the run is not editable', () => {
    renderArtifacts([MAPPING_WORKBOOK], false);

    expect(screen.queryByText(ALERT_TEXT)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Validate Files' })).toBeDisabled();
    expect(
      screen.queryByText(
        'Files can be validated once the mapping workbook and every sample data file are uploaded.',
      ),
    ).not.toBeInTheDocument();
  });
});
