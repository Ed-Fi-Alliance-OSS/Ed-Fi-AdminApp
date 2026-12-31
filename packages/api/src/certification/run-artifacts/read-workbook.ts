import {
  ASSESSMENTS_TEMPLATE,
  CERT_ARTIFACT_MESSAGES,
  CERT_ASSESSMENT_NAME_MAX_LENGTH,
  findColumnIndex,
  listAssessments,
  normalizeName,
  ParsedTable,
  ParsedWorkbook,
  sameName,
  TEMPLATE_SHEETS,
} from '@edanalytics/models';
import { zipSync } from 'fflate';
import readExcelFile, { type CellValue, type Sheet } from 'read-excel-file/node';
import { expandZip } from './expand-zip';
import { rebuildSheets } from './rebuild-sheets';
import { hasText, isZip, ReadResult, refuse, UploadedArtifact } from './uploaded-artifact';
import { WorkbookTooBigError } from './workbook-too-big-error';

export const MAX_EXPANDED_BYTES = 25 * 1024 * 1024;
export const MAX_WORKBOOK_CELLS = 500_000;
const MAX_WORKBOOK_ENTRIES = 500;
const LONE_SURROGATE = /\p{Surrogate}/u;

const isStorable = (text: string): boolean => !text.includes('\0') && !LONE_SURROGATE.test(text);

const createCellReader = () => {
  let textLength = 0;
  return (cell: CellValue | null | undefined): string => {
    const text = cell instanceof Date ? cell.toISOString() : String(cell ?? '');
    textLength += text.length;
    if (textLength > MAX_EXPANDED_BYTES) {
      throw new WorkbookTooBigError();
    }
    if (!isStorable(text)) {
      throw new Error('A cell has a character that jsonb refuses');
    }
    return text.trim();
  };
};

const toParsedWorkbook = (sheets: Sheet[]): ParsedWorkbook => {
  const grids = new Set(sheets.map(({ data }) => data));
  if (grids.size < sheets.length) {
    throw new Error('Two sheets share one grid, which was counted once');
  }

  const toText = createCellReader();
  const toTable = ([header = [], ...body]: Sheet['data']): ParsedTable => ({
    columns: header.map(toText),
    rows: body.map((row) => header.map((_, index) => toText(row[index]))).filter(hasText),
  });

  const workbook: ParsedWorkbook = {};
  for (const name of TEMPLATE_SHEETS) {
    const found = sheets.find(({ sheet }) => sameName(sheet, name));
    if (found) {
      workbook[name] = toTable(found.data);
    }
  }
  return workbook;
};

const parseWorkbook = async (content: Buffer): Promise<ParsedWorkbook> => {
  const files = expandZip(content, {
    maxBytes: MAX_EXPANDED_BYTES,
    maxEntries: MAX_WORKBOOK_ENTRIES,
  });
  if (!files) {
    throw new WorkbookTooBigError();
  }
  const plainFiles = rebuildSheets(files, MAX_WORKBOOK_CELLS);
  const trustedZip = Buffer.from(zipSync(plainFiles, { level: 0 }));
  // The library trims before we can count the text, and one long string can fill many cells.
  return toParsedWorkbook(await readExcelFile(trustedZip, { trim: false }));
};

const findRepeatedNames = (names: string[]): string[] => {
  const firstSpellings = new Map<string, string>();
  const repeated = new Set<string>();
  for (const name of names) {
    const key = normalizeName(name);
    const firstSpelling = firstSpellings.get(key);
    if (firstSpelling === undefined) {
      firstSpellings.set(key, name);
    } else {
      repeated.add(firstSpelling);
    }
  }
  return [...repeated];
};

const findListProblems = (workbook: ParsedWorkbook): string[] => {
  const names = listAssessments(workbook);
  if (names.length === 0) {
    return [CERT_ARTIFACT_MESSAGES.noAssessment];
  }
  const shortNames = names.filter((name) => name.length <= CERT_ASSESSMENT_NAME_MAX_LENGTH);
  const problems = findRepeatedNames(shortNames).map(CERT_ARTIFACT_MESSAGES.repeatedAssessment);
  if (shortNames.length < names.length) {
    problems.push(CERT_ARTIFACT_MESSAGES.assessmentNameTooLong);
  }
  return problems;
};

const findSheetProblems = (
  workbook: ParsedWorkbook,
  sheet: keyof typeof ASSESSMENTS_TEMPLATE,
): string[] => {
  const table = workbook[sheet];
  if (!table) {
    return [CERT_ARTIFACT_MESSAGES.noSheet(sheet)];
  }
  const missingColumns = ASSESSMENTS_TEMPLATE[sheet].filter(
    (column) => findColumnIndex(table, column) === -1,
  );
  if (missingColumns.length > 0) {
    return missingColumns.map((column) => CERT_ARTIFACT_MESSAGES.noColumn(sheet, column));
  }
  return sheet === 'Assessments' ? findListProblems(workbook) : [];
};

const findTemplateProblems = (workbook: ParsedWorkbook): string[] => [
  ...findSheetProblems(workbook, 'Assessments'),
  ...findSheetProblems(workbook, 'ElementDefinitions'),
];

export const readWorkbook = async ({
  fileName,
  content,
}: UploadedArtifact): Promise<ReadResult<ParsedWorkbook>> => {
  if (content.length === 0) {
    return refuse(CERT_ARTIFACT_MESSAGES.empty);
  }
  if (!/\.xlsx$/i.test(fileName) || !isZip(content)) {
    return refuse(CERT_ARTIFACT_MESSAGES.workbookType);
  }

  let workbook: ParsedWorkbook;
  try {
    workbook = await parseWorkbook(content);
  } catch (error) {
    return refuse(
      error instanceof WorkbookTooBigError
        ? CERT_ARTIFACT_MESSAGES.workbookExpandsTooBig
        : CERT_ARTIFACT_MESSAGES.workbookUnreadable,
    );
  }

  const problems = findTemplateProblems(workbook);
  return problems.length > 0 ? refuse(...problems) : { ok: true, content: workbook };
};
