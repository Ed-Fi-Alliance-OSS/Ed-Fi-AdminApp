export type ParsedTable = { columns: string[]; rows: string[][] };

export const TEMPLATE_SHEETS = [
  'Product',
  'Assessments',
  'ElementDefinitions',
  'EnumerationDefinitions',
  'EnumerationItems',
] as const;
export type TemplateSheet = (typeof TEMPLATE_SHEETS)[number];
export type ParsedWorkbook = Partial<Record<TemplateSheet, ParsedTable>>;

const ASSESSMENT_NAME_COLUMN = 'Assessment Type';
const ED_FI_NAME_COLUMN = 'Ed-Fi ODS/API Element Complete Name';

export const ASSESSMENTS_TEMPLATE = {
  Assessments: [ASSESSMENT_NAME_COLUMN],
  ElementDefinitions: [ASSESSMENT_NAME_COLUMN, 'Element', 'Data Type', ED_FI_NAME_COLUMN],
} as const;

export const normalizeName = (name: string): string =>
  name.trim().replace(/\s+/g, ' ').toLowerCase();

export const sameName = (a: string, b: string): boolean => normalizeName(a) === normalizeName(b);

export const findColumnIndex = (table: ParsedTable, name: string): number =>
  table.columns.findIndex((column) => sameName(column, name));

/** The template leaves the descriptor column, right after the Ed-Fi name, without a header. */
export const findDescriptorColumnIndex = (elementDefinitions: ParsedTable): number => {
  const nameIndex = findColumnIndex(elementDefinitions, ED_FI_NAME_COLUMN);
  if (nameIndex === -1) {
    return -1;
  }
  const next = nameIndex + 1;
  return elementDefinitions.columns[next]?.trim() === '' ? next : -1;
};

export const listAssessments = (workbook: ParsedWorkbook): string[] => {
  const sheet = workbook.Assessments;
  if (!sheet) {
    return [];
  }
  const nameIndex = findColumnIndex(sheet, ASSESSMENT_NAME_COLUMN);
  return sheet.rows.map((row) => row[nameIndex]?.trim() ?? '').filter(Boolean);
};
