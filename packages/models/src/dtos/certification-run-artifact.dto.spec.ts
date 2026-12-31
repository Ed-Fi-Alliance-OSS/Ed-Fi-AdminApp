import 'reflect-metadata';
import {
  CERT_ARTIFACT_MESSAGES,
  CERT_ASSESSMENT_NAME_MAX_LENGTH,
  CERT_RUN_ARTIFACT_KIND,
  CERT_RUN_ARTIFACT_STATUS,
  CertificationRunArtifactDto,
  maxFileBytes,
  toCertificationRunArtifactsDto,
} from '../index';

describe('toCertificationRunArtifactsDto', () => {
  it('keeps the nested artifacts and drops unknown properties', () => {
    const artifact = {
      kind: CERT_RUN_ARTIFACT_KIND.SAMPLE_DATA,
      assessmentName: 'ELA',
      status: CERT_RUN_ARTIFACT_STATUS.PENDING_VALIDATION,
      artifactId: 4,
      fileName: 'ela.csv',
      uploadedByName: 'Ana',
      uploadedAt: '2026-01-01T00:00:00.000Z',
    };
    const dto = toCertificationRunArtifactsDto({
      maxFileMb: 5,
      artifacts: [{ ...artifact, content: 'secret' } as never],
    });
    expect(dto.maxFileMb).toBe(5);
    expect(dto.artifacts[0]).toBeInstanceOf(CertificationRunArtifactDto);
    expect(dto.artifacts[0]).toEqual(artifact);
  });
});

describe('maxFileBytes', () => {
  it.each([
    [5, 5_242_880],
    [0.3, 314_572],
  ])('gives the whole bytes of %d MB', (mb, bytes) => {
    expect(maxFileBytes(mb)).toBe(bytes);
  });
});

describe('CERT_ARTIFACT_MESSAGES', () => {
  const M = CERT_ARTIFACT_MESSAGES;

  it('has the fixed texts', () => {
    expect([
      M.noFile,
      M.empty,
      M.workbookType,
      M.workbookUnreadable,
      M.workbookExpandsTooBig,
      M.noAssessment,
      M.assessmentNameTooLong,
      M.sampleType,
      M.sampleNoColumns,
      M.sampleNoRows,
      M.sampleExpandsTooBig,
      M.notEditable,
      M.notAssessmentsRun,
      M.assessmentNotListed,
    ]).toEqual([
      'Choose a file to upload.',
      'The file is empty.',
      'The mapping workbook must be an Excel file (.xlsx).',
      "The workbook can't be read. Open it in Excel, save it again as .xlsx, and upload it. If it has a chart on its own sheet, remove that sheet.",
      "The workbook is too big once it's opened. Remove what the template doesn't need, and upload it again.",
      'The "Assessments" sheet lists no assessment.',
      'The "Assessments" sheet has an assessment name over 255 characters.',
      'Sample data must be a CSV file (.csv).',
      'The file has no column names in its first row.',
      'The file has no rows of data.',
      'The file is too big once its short rows are completed. Remove the columns that have no data, and upload it again.',
      "Files can't be changed in this run's current status.",
      'Only an Assessments run takes these files.',
      "The mapping workbook doesn't list this assessment.",
    ]);
    expect(CERT_ASSESSMENT_NAME_MAX_LENGTH).toBe(255);
  });

  it('renders the texts that take arguments', () => {
    expect(M.tooBig(5)).toBe('Files can be up to 5 MB.');
    expect(M.fileTooBig('ela.csv', 5242881, 5)).toBe('ela.csv is 5.1 MB. Files can be up to 5 MB.');
    expect(M.fileTooBig('ela.csv', 6 * 1024 * 1024, 5)).toBe(
      'ela.csv is 6 MB. Files can be up to 5 MB.',
    );
    expect(M.noSheet('Assessments')).toBe('The workbook has no "Assessments" sheet.');
    expect(M.noColumn('ElementDefinitions', 'Element')).toBe(
      'The "ElementDefinitions" sheet has no "Element" column.',
    );
    expect(M.repeatedAssessment('ELA')).toBe('The "Assessments" sheet lists "ELA" more than once.');
    expect(M.sampleIsExcel('ela.xlsx')).toBe(
      'ela.xlsx is an Excel file. Sample data must be a CSV file: in Excel, choose File > Save As > CSV (Comma delimited), and upload the CSV file.',
    );
    expect(M.sampleRowLength(3)).toBe('Line 3 has more values than there are columns.');
    expect(M.sampleUnreadable(3)).toBe(
      "The file can't be read as CSV. Check the quotes near line 3.",
    );
  });
});
