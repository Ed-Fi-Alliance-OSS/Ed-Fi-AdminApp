import { ZipFiles } from './expand-zip';

export const MAX_WORKBOOK_CELLS = 500_000;
export const MAX_TAG_BYTES = 256 * 1024;
const MAX_BYTES_PER_CHARACTER = 3;

export class WorkbookTooBigError extends Error {}

const PROLOG = /^\s*<\?xml[^<>?]*\?>/;
// Bounded and with an optional end, so that a long tag still matches and can be measured.
const TAG = new RegExp(
  `[^<]*(<(/?)([^\\s/>"'=!?<]{1,${MAX_TAG_BYTES}})((?:[^"'<>]|"[^"]*"|'[^']*'){0,${MAX_TAG_BYTES}})(>?))`,
  'y',
);
const ATTRIBUTE = /[\t-\r ]+([^\s/>"'=<]+)=(?:"([^"]*)"|'([^']*)')/y;
const END_OF_ATTRIBUTES = /^[\t-\r ]*\/?$/;
const ADDRESS_NAME = /^(?!xmlns:)(?:[^:]+:)?r$/;
const ROW_ADDRESS = /^\d{1,7}$/;
const CELL_ADDRESS = /^([A-Z]{1,3})(\d{1,7})$/;
const LETTERS = 26;
const CODE_BEFORE_A = 64;

const localName = (name: string): string => name.slice(name.indexOf(':') + 1);

const refuseSheet = (): never => {
  throw new Error('The size of the sheet cannot be judged');
};

const isTooLong = (tag: string): boolean =>
  tag.length * MAX_BYTES_PER_CHARACTER > MAX_TAG_BYTES && Buffer.byteLength(tag) > MAX_TAG_BYTES;

const readAddress = (attributes: string): string | undefined => {
  let address: string | undefined;
  let position = 0;
  ATTRIBUTE.lastIndex = 0;
  for (let match = ATTRIBUTE.exec(attributes); match; match = ATTRIBUTE.exec(attributes)) {
    position = ATTRIBUTE.lastIndex;
    const name = match[1];
    if (name === 'r' || name.endsWith(':r')) {
      if (address !== undefined || !ADDRESS_NAME.test(name)) {
        refuseSheet();
      }
      address = match[2] ?? match[3];
    }
  }
  return END_OF_ATTRIBUTES.test(attributes.slice(position)) ? address : refuseSheet();
};

const toRowNumber = (address: string): number =>
  ROW_ADDRESS.test(address) ? Number(address) : refuseSheet();

const toCellPosition = (address: string): { row: number; column: number } => {
  const [, letters, row] = CELL_ADDRESS.exec(address) ?? refuseSheet();
  const column = [...letters].reduce(
    (total, letter) => total * LETTERS + letter.charCodeAt(0) - CODE_BEFORE_A,
    0,
  );
  return { row: Number(row), column };
};

const countSheetCells = (xml: string): number => {
  let lastRow = 0;
  let lastFilledRow = 0;
  let lastFilledColumn = 0;
  let currentRow: number | undefined;
  let currentColumn = 0;
  let hasSheetData = false;

  const openRow = (address: string | undefined) => {
    currentRow = address === undefined ? undefined : toRowNumber(address);
    currentColumn = 0;
    lastRow = Math.max(lastRow + (currentRow === undefined ? 1 : 0), currentRow ?? 0);
  };

  const openCell = (address: string | undefined, isEmpty: boolean) => {
    if (address === undefined) {
      currentRow ??= lastRow;
      currentColumn++;
    } else {
      const { row, column } = toCellPosition(address);
      currentRow ??= row;
      if (row !== currentRow) {
        refuseSheet();
      }
      currentColumn = column;
      lastRow = Math.max(lastRow, row);
    }
    if (!isEmpty) {
      lastFilledRow = lastRow;
      lastFilledColumn = Math.max(lastFilledColumn, currentColumn);
    }
  };

  let position = PROLOG.exec(xml)?.[0].length ?? 0;
  TAG.lastIndex = position;
  for (let match = TAG.exec(xml); match; match = TAG.exec(xml)) {
    position = TAG.lastIndex;
    const [, tag, closing, name, attributes, end] = match;
    if (isTooLong(tag)) {
      throw new WorkbookTooBigError();
    }
    if (!end) {
      refuseSheet();
    }
    if (closing) {
      continue;
    }
    const element = localName(name);
    if (element === 'row') {
      openRow(readAddress(attributes));
    } else if (element === 'c') {
      openCell(readAddress(attributes), attributes.endsWith('/'));
    } else if (element === 'sheetData') {
      if (hasSheetData) {
        refuseSheet();
      }
      hasSheetData = true;
    }
  }
  if (xml.includes('<', position)) {
    refuseSheet();
  }
  return Math.max(lastRow, lastFilledRow * lastFilledColumn);
};

/**
 * An upper bound of the grid that `read-excel-file` fills. It reads less XML than the library
 * does and throws for the rest, because a sheet that only the library understands isn't counted.
 */
export const countCells = (files: ZipFiles): number =>
  Object.values(files)
    .map((content) => new TextDecoder().decode(content))
    .filter((xml) => xml.includes('sheetData'))
    .reduce((total, xml) => total + countSheetCells(xml), 0);
