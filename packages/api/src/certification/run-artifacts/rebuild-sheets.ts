import { strToU8 } from 'fflate';
import { ZipFiles } from './expand-zip';
import { readTags, SheetTag } from './sheet-tags';
import { WorkbookTooBigError } from './workbook-too-big-error';
import { hasLongToken } from './xml-tokens';

type CellAttributes = { r?: string; s?: string; t?: string };
type OpenCell = { row: number; column: number; attributes: string; start: number };

const SHEET_DATA_TAG = /<(?:[^\s<>"'=/]*:)?sheetData[\s/>]/;
const ATTRIBUTE = /[\t-\r ]+([^\s/>"'=<]+)=(?:"([^"]*)"|'([^']*)')/y;
const END_OF_ATTRIBUTES = /^[\t-\r ]*\/?$/;
const KNOWN_ATTRIBUTE = /(?:^|:)([rst])$/;
const PLAIN_ATTRIBUTE = /^(?!xmlns:)(?:[^:]+:)?[rst]$/;
const ROW_ADDRESS = /^\d{1,7}$/;
const CELL_ADDRESS = /^([A-Z]{1,3})(\d{1,7})$/;
const STYLE = /^\d{1,7}$/;
const CELL_TYPES = ['b', 'd', 'e', 'inlineStr', 'n', 's', 'str'];
const LETTERS = 26;
const CODE_BEFORE_A = 64;
const WORKSHEET_ROOT = /^\s*(?:<\?xml[^<>?]*\?>\s*)?<(?:[^\s<>"'=/:]*:)?worksheet[\s/>]/;

const refuseSheet = (): never => {
  throw new Error('The sheet cannot be judged');
};

const refuseSheetIf = (isWrong: boolean): void => {
  if (isWrong) {
    refuseSheet();
  }
};

const readAttributes = (attributes: string): CellAttributes => {
  const known: CellAttributes = {};
  let position = 0;
  ATTRIBUTE.lastIndex = 0;
  for (let match = ATTRIBUTE.exec(attributes); match; match = ATTRIBUTE.exec(attributes)) {
    position = ATTRIBUTE.lastIndex;
    const key = KNOWN_ATTRIBUTE.exec(match[1])?.[1] as keyof CellAttributes | undefined;
    if (key) {
      if (known[key] !== undefined || !PLAIN_ATTRIBUTE.test(match[1])) {
        refuseSheet();
      }
      known[key] = match[2] ?? match[3];
    }
  }
  return END_OF_ATTRIBUTES.test(attributes.slice(position)) ? known : refuseSheet();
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

const toColumnLetters = (column: number): string => {
  let letters = '';
  for (let rest = column; rest > 0; rest = Math.floor((rest - 1) / LETTERS)) {
    letters = String.fromCharCode(CODE_BEFORE_A + 1 + ((rest - 1) % LETTERS)) + letters;
  }
  return letters;
};

const toStyleAndType = ({ s, t }: CellAttributes): string => {
  if ((s !== undefined && !STYLE.test(s)) || (t !== undefined && !CELL_TYPES.includes(t))) {
    refuseSheet();
  }
  // The library empties the cells of type "e", and an error like #N/A must not disappear.
  const type = t === 'e' ? 'str' : t;
  return (s === undefined ? '' : ` s="${s}"`) + (type === undefined ? '' : ` t="${type}"`);
};

const isCellContent = ({ name, isClosing, textBefore }: SheetTag): boolean =>
  /\S/.test(textBefore) && !(isClosing && name === 'f');

const rebuildSheet = (xml: string): { xml: string; cells: number } => {
  const output: string[] = ['<worksheet><sheetData>'];
  let hasSheetData = false;
  let isSheetDataOpen = false;
  let isRowOpen = false;
  let row: number | undefined;
  let previousRow = 0;
  let column = 0;
  let cell: OpenCell | undefined;
  let hasContent = false;
  let lastWrittenRow = 0;
  let lastWrittenColumn = 0;

  const setRow = (number: number): void => {
    refuseSheetIf(row === undefined ? number <= previousRow : number !== row);
    row = number;
  };

  const openRow = ({ attributes }: SheetTag): void => {
    refuseSheetIf(isRowOpen);
    isRowOpen = true;
    row = undefined;
    column = 0;
    const { r } = readAttributes(attributes);
    if (r !== undefined) {
      setRow(toRowNumber(r));
    }
  };

  const closeRow = (): void => {
    refuseSheetIf(!isRowOpen || cell !== undefined);
    isRowOpen = false;
    previousRow = row ?? previousRow + 1;
    if (lastWrittenRow === previousRow) {
      output.push('</row>');
    }
  };

  const openCell = ({ attributes, end }: SheetTag): void => {
    refuseSheetIf(!isRowOpen || cell !== undefined);
    const known = readAttributes(attributes);
    const position =
      known.r === undefined
        ? { row: row ?? previousRow + 1, column: column + 1 }
        : toCellPosition(known.r);
    refuseSheetIf(position.column <= column);
    setRow(position.row);
    column = position.column;
    hasContent = false;
    cell = { ...position, attributes: toStyleAndType(known), start: end };
  };

  const closeCell = (end: number): void => {
    const closed = cell ?? refuseSheet();
    cell = undefined;
    if (!hasContent) {
      return;
    }
    if (lastWrittenRow !== closed.row) {
      output.push(`<row r="${closed.row}">`);
      lastWrittenRow = closed.row;
    }
    const address = toColumnLetters(closed.column) + closed.row;
    output.push(`<c r="${address}"${closed.attributes}>`, xml.slice(closed.start, end), '</c>');
    lastWrittenColumn = Math.max(lastWrittenColumn, closed.column);
  };

  const readSheetDataTag = ({ isClosing, isSelfClosing }: SheetTag): void => {
    refuseSheetIf(isRowOpen || isClosing !== isSheetDataOpen || (hasSheetData && !isClosing));
    hasSheetData = true;
    isSheetDataOpen = !isClosing && !isSelfClosing;
  };

  const readRowTag = (tag: SheetTag): void => {
    if (!tag.isClosing) {
      openRow(tag);
    }
    if (tag.isClosing || tag.isSelfClosing) {
      closeRow();
    }
  };

  const readCellTag = (tag: SheetTag): void => {
    if (!tag.isClosing) {
      openCell(tag);
    }
    if (tag.isClosing || tag.isSelfClosing) {
      closeCell(tag.start);
    }
  };

  for (const tag of readTags(xml)) {
    if (cell && isCellContent(tag)) {
      hasContent = true;
    }
    if (tag.name === 'sheetData') {
      readSheetDataTag(tag);
    } else if (isSheetDataOpen && tag.name === 'row') {
      readRowTag(tag);
    } else if (isSheetDataOpen && tag.name === 'c') {
      readCellTag(tag);
    }
  }
  refuseSheetIf(!hasSheetData || isSheetDataOpen);

  output.push('</sheetData></worksheet>');
  return { xml: output.join(''), cells: lastWrittenRow * lastWrittenColumn };
};

/**
 * Gives the library plain worksheets that hold only the cells with content, so that its grid is
 * the one counted here. Two kinds of files are left out, and the library fails if it needs one:
 * those with sheet data that are no worksheet, like the values cached from another workbook, and
 * those with a token that is slow to read. An image can look like that, and nothing needs it.
 */
export const rebuildSheets = (files: ZipFiles, maxCells: number): ZipFiles => {
  const rebuilt: ZipFiles = {};
  let totalCells = 0;
  for (const [name, content] of Object.entries(files)) {
    const xml = new TextDecoder().decode(content);
    if (!SHEET_DATA_TAG.test(xml)) {
      if (!hasLongToken(xml)) {
        rebuilt[name] = content;
      }
    } else if (WORKSHEET_ROOT.test(xml)) {
      const sheet = rebuildSheet(xml);
      totalCells += sheet.cells;
      if (totalCells > maxCells) {
        throw new WorkbookTooBigError();
      }
      rebuilt[name] = strToU8(sheet.xml);
    }
  }
  return rebuilt;
};
