import { Expose, Type } from 'class-transformer';
import { makeSerializer } from '../utils/make-serializer';

export const CERT_RUN_ARTIFACT_KIND = {
  MAPPING_WORKBOOK: 'MAPPING_WORKBOOK',
  SAMPLE_DATA: 'SAMPLE_DATA',
} as const;
export type CertRunArtifactKind =
  (typeof CERT_RUN_ARTIFACT_KIND)[keyof typeof CERT_RUN_ARTIFACT_KIND];

export const CERT_RUN_ARTIFACT_STATUS = {
  MISSING: 'MISSING',
  PENDING_VALIDATION: 'PENDING_VALIDATION',
} as const;
export type CertRunArtifactStatus =
  (typeof CERT_RUN_ARTIFACT_STATUS)[keyof typeof CERT_RUN_ARTIFACT_STATUS];

export const CERT_ASSESSMENT_NAME_MAX_LENGTH = 255;

export class CertificationRunArtifactDto {
  @Expose()
  kind: CertRunArtifactKind;

  /** Null for the mapping workbook, which covers every assessment. */
  @Expose()
  assessmentName: string | null;

  @Expose()
  status: CertRunArtifactStatus;

  @Expose()
  artifactId: number | null;

  @Expose()
  fileName: string | null;

  @Expose()
  uploadedByName: string | null;

  @Expose()
  uploadedAt: string | null;
}

export class CertificationRunArtifactsDto {
  @Expose()
  maxFileMb: number;

  @Expose()
  @Type(() => CertificationRunArtifactDto)
  artifacts: CertificationRunArtifactDto[];
}

export const toCertificationRunArtifactsDto = makeSerializer<
  CertificationRunArtifactsDto,
  CertificationRunArtifactsDto
>(CertificationRunArtifactsDto);

/** `data` of the 409 that asks to confirm which sample data a new workbook removes. */
export type SampleDataRemovalData = { sampleDataToDelete: string[] };

/** `data` of the 400 that lists what is wrong with an uploaded file. */
export type ArtifactProblemsData = { problems: string[] };

const BYTES_PER_MB = 1024 * 1024;

export const maxFileBytes = (mb: number): number => Math.floor(mb * BYTES_PER_MB);

const roundedUpMb = (bytes: number): number => Math.ceil((bytes / BYTES_PER_MB) * 10) / 10;

const tooBig = (mb: number): string => `Files can be up to ${mb} MB.`;

export const CERT_ARTIFACT_MESSAGES = {
  noFile: 'Choose a file to upload.',
  tooBig,
  fileTooBig: (fileName: string, bytes: number, mb: number): string =>
    `${fileName} is ${roundedUpMb(bytes)} MB. ${tooBig(mb)}`,
  empty: 'The file is empty.',
  workbookType: 'The mapping workbook must be an Excel file (.xlsx).',
  workbookUnreadable:
    "The workbook can't be read. Open it in Excel, save it again as .xlsx, and upload it. If it has a chart on its own sheet, remove that sheet.",
  workbookExpandsTooBig:
    "The workbook is too big once it's opened. Remove what the template doesn't need, and upload it again.",
  noSheet: (sheet: string): string => `The workbook has no "${sheet}" sheet.`,
  noColumn: (sheet: string, column: string): string =>
    `The "${sheet}" sheet has no "${column}" column.`,
  noAssessment: 'The "Assessments" sheet lists no assessment.',
  repeatedAssessment: (name: string): string =>
    `The "Assessments" sheet lists "${name}" more than once.`,
  assessmentNameTooLong: `The "Assessments" sheet has an assessment name over ${CERT_ASSESSMENT_NAME_MAX_LENGTH} characters.`,
  sampleIsExcel: (fileName: string): string =>
    `${fileName} is an Excel file. Sample data must be a CSV file: in Excel, choose File > Save As > CSV (Comma delimited), and upload the CSV file.`,
  sampleType: 'Sample data must be a CSV file (.csv).',
  sampleNoColumns: 'The file has no column names in its first row.',
  sampleNoRows: 'The file has no rows of data.',
  sampleExpandsTooBig:
    'The file is too big once its short rows are completed. Remove the columns that have no data, and upload it again.',
  sampleRowLength: (line: number): string => `Line ${line} has more values than there are columns.`,
  sampleUnreadable: (line: number): string =>
    `The file can't be read as CSV. Check the quotes near line ${line}.`,
  notEditable: "Files can't be changed in this run's current status.",
  notAssessmentsRun: 'Only an Assessments run takes these files.',
  assessmentNotListed: "The mapping workbook doesn't list this assessment.",
} as const;
