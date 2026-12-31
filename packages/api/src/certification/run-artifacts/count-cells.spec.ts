import { strToU8 } from 'fflate';
import { countCells, MAX_TAG_BYTES, WorkbookTooBigError } from './count-cells';

const count = (sheetXml: string): number => countCells({ 'xl/sheet.xml': strToU8(sheetXml) });
const sheet = (rows: string): string =>
  `<?xml version="1.0"?>\n<worksheet><sheetData>${rows}</sheetData></worksheet>`;

const FAR_CELLS = 100_000 * 16_384;

describe('countCells', () => {
  it('multiplies the last row by the last column', () => {
    const rows =
      '<row r="1" spans="1:3" x14ac:dyDescent="0.25"><c r="C1" t="s"><v>0</v></c></row>' +
      '<row r="4"><c r="A4"><v>1</v></c></row>';

    expect(count(sheet(rows))).toBe(12);
  });

  it('adds up the worksheets, wherever they are, and skips other files', () => {
    const xml = strToU8(sheet('<row r="2"><c r="B2"><v>1</v></c></row>'));

    expect(
      countCells({
        'xl/worksheets/sheet1.xml': xml,
        'odd/place.xml': xml,
        'a.xml': strToU8('<a/>'),
      }),
    ).toBe(8);
  });

  it('numbers the rows and cells that have no address', () => {
    const row = '<row><c><v>1</v></c><c><v>2</v></c><c/><c><v>3</v></c></row>';

    expect(count(sheet(row + row))).toBe(8);
  });

  it('takes the row number from the cell when the row has none', () => {
    expect(count(sheet('<row><c r="B9"><v>1</v></c></row>'))).toBe(18);
  });

  it('counts a stray cell without content as one more row, not as a wider grid', () => {
    const rows =
      '<row r="1"><c r="B1"><v>1</v></c></row><row r="1048576"><c r="XFD1048576" s="1"/></row>';

    expect(count(sheet(rows))).toBe(1_048_576);
  });

  it('ignores the declared dimension, as the library does', () => {
    const xml =
      '<worksheet><dimension ref="A1:XFD1048576"/><sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData></worksheet>';

    expect(count(xml)).toBe(1);
  });

  it.each([
    [
      'double quotes',
      '<row r="1"><c r="XFD1"><v>1</v></c></row><row r="100000"><c r="A100000"><v>1</v></c></row>',
    ],
    [
      'single quotes',
      "<row r='1'><c r='XFD1'><v>1</v></c></row><row r='100000'><c r='A100000'><v>1</v></c></row>",
    ],
    [
      'prefixes',
      '<x:row y:r="1"><x:c y:r="XFD1"><v>1</v></x:c></x:row><x:row y:r="100000"><x:c y:r="A100000"><v>1</v></x:c></x:row>',
    ],
    [
      'line breaks',
      '<row\nr="1"\n><c\tr="XFD1"><v>1</v></c></row><row\r\nr="100000"><c r="A100000"\n><v>1</v></c></row>',
    ],
    [
      'a > inside an attribute',
      '<row a=">" r="1"><c a=\'">\' r="XFD1"><v>1</v></c></row><row r="100000"><c r="A100000"><v>1</v></c></row>',
    ],
  ])('sees far cells written with %s', (_, rows) => {
    expect(count(sheet(rows))).toBe(FAR_CELLS);
  });

  it.each([
    ['a character entity in an address', '<row r="1"><c r="&#88;FD1"><v>1</v></c></row>'],
    ['an exponent as the row number', '<row r="1e9"/>'],
    ['an infinite row number', '<row r="Infinity"/>'],
    ['a row number over seven digits', '<row r="10000000"/>'],
    ['a lower case address', '<row r="1"><c r="xfd1"/></row>'],
    ['spaces around the equals sign', '<row r="1"><c r = "XFD1"/></row>'],
    ['an attribute without quotes', '<row r=1/>'],
    ['two addresses in one cell', '<row r="1"><c r="A1" x:r="XFD1"/></row>'],
    ['an address in a namespace declaration', '<row r="1"><c xmlns:r="A1"/></row>'],
    ['an address after two prefixes', '<row r="1"><c xmlns:a:r="XFD1"/></row>'],
    ['an address after an empty prefix', '<row r="1"><c :r="XFD1"/></row>'],
    ['a cell of another row', '<row r="1"><c r="B5"/></row>'],
    ['a comment', '<!-- <row r="1"> --><row r="1"/>'],
    ['a CDATA section', '<row r="1"><c r="A1"><v><![CDATA[1]]></v></c></row>'],
    ['an open quote', '<row r="1><c r="A1"/></row>'],
    ['a second sheetData', '</sheetData><sheetData><row r="1"/>'],
  ])('throws for %s', (_, rows) => {
    expect(() => count(sheet(rows))).toThrow();
  });

  describe('with a long tag', () => {
    const fillTo = (bytes: number, start: string, filler: string, end: string): string =>
      start + filler.repeat((bytes - start.length - end.length) / Buffer.byteLength(filler)) + end;

    it.each([
      ['spaces', '<z', ' ', '/>'],
      ['one quoted value', '<z a="', 'x', '"/>'],
      ['one name', '<z', 'z', '/>'],
      ['letters of two bytes', '<z a="', 'é', '" />'],
    ])('accepts %s up to the limit and refuses one more', (_, start, filler, end) => {
      const step = Buffer.byteLength(filler);

      expect(count(sheet(fillTo(MAX_TAG_BYTES, start, filler, end)))).toBe(0);
      expect(() => count(sheet(fillTo(MAX_TAG_BYTES + step, start, filler, end)))).toThrow(
        WorkbookTooBigError,
      );
    });

    it('refuses a long closing tag', () => {
      const row = `<row r="1">${fillTo(MAX_TAG_BYTES + 1, '</row', ' ', '>')}`;

      expect(() => count(sheet(row))).toThrow(WorkbookTooBigError);
    });

    it('refuses a tag that is far over the limit', () => {
      const tag = fillTo(10_000_000, '<z ', 'a="" ', '/>');

      expect(() => count(sheet(tag))).toThrow(WorkbookTooBigError);
    });
  });

  it('skips a UTF-16 sheet, which the library cannot read either', () => {
    const xml = Buffer.from(`\uFEFF${sheet('<row r="9999999"/>')}`, 'utf16le');

    expect(countCells({ 'xl/sheet.xml': xml })).toBe(0);
  });
});
