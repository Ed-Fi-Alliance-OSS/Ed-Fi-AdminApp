import { CERT_ARTIFACT_MESSAGES, ParsedTable } from '@edanalytics/models';
import { CsvError, parse } from 'csv-parse/sync';
import { completeRows } from './complete-rows';
import {
  hasText,
  isPdf,
  isXls,
  isZip,
  ReadResult,
  refuse,
  UploadedArtifact,
} from './uploaded-artifact';

export const MAX_ADDED_CELLS = 5_000_000;

const decode = (content: Buffer): string => {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(content);
  } catch {
    return new TextDecoder('windows-1252').decode(content);
  }
};

const lineOfNextRow = (text: string, bytesRead: number): number => {
  const bytes = Buffer.from(text);
  const blankLines = /^[\r\n]*/.exec(bytes.toString('utf8', bytesRead))?.[0] ?? '';
  return (bytes.toString('utf8', 0, bytesRead) + blankLines).split('\n').length;
};

const parseCsv = (text: string): ReadResult<string[][]> => {
  let bytesRead = 0;
  try {
    const content: string[][] = parse(text, {
      bom: true,
      record_delimiter: ['\r\n', '\n'],
      skip_empty_lines: true,
      on_record: (record, { bytes }) => {
        bytesRead = bytes;
        return record;
      },
    });
    return { ok: true, content };
  } catch (error) {
    // `error.lines` counts a CRLF inside quotes twice, and gives the last line for an open quote.
    const line = lineOfNextRow(text, bytesRead);
    const isRowLength =
      error instanceof CsvError && error.code === 'CSV_RECORD_INCONSISTENT_FIELDS_LENGTH';
    return refuse(
      isRowLength
        ? CERT_ARTIFACT_MESSAGES.sampleRowLength(line)
        : CERT_ARTIFACT_MESSAGES.sampleUnreadable(line),
    );
  }
};

export const readSampleData = ({
  fileName,
  content,
}: UploadedArtifact): ReadResult<ParsedTable> => {
  if (content.length === 0) {
    return refuse(CERT_ARTIFACT_MESSAGES.empty);
  }
  if (/\.xlsx?$/i.test(fileName) || isZip(content) || isXls(content)) {
    return refuse(CERT_ARTIFACT_MESSAGES.sampleIsExcel(fileName));
  }
  if (!/\.csv$/i.test(fileName) || isPdf(content) || content.includes(0)) {
    return refuse(CERT_ARTIFACT_MESSAGES.sampleType);
  }

  const text = completeRows(decode(content), MAX_ADDED_CELLS);
  if (text === null) {
    return refuse(CERT_ARTIFACT_MESSAGES.sampleExpandsTooBig);
  }
  const parsed = parseCsv(text);
  if (parsed.ok === false) {
    return parsed;
  }

  const [header = [], ...body] = parsed.content;
  if (!hasText(header)) {
    return refuse(CERT_ARTIFACT_MESSAGES.sampleNoColumns);
  }
  const rows = body.filter(hasText);
  if (rows.length === 0) {
    return refuse(CERT_ARTIFACT_MESSAGES.sampleNoRows);
  }
  return { ok: true, content: { columns: header.map((name) => name.trim()), rows } };
};
