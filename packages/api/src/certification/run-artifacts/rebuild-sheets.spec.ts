import { strFromU8, strToU8 } from 'fflate';
import { rebuildSheets } from './rebuild-sheets';
import { MAX_TAG_BYTES } from './xml-tokens';
import { WorkbookTooBigError } from './workbook-too-big-error';

const UNLIMITED = Number.MAX_SAFE_INTEGER;
const SPACES = 5_000_000;
const PATH = 'xl/sheet.xml';

const rebuild = (sheetXml: string, maxCells = UNLIMITED) =>
  rebuildSheets({ [PATH]: strToU8(sheetXml) }, maxCells);
const rebuiltXml = (sheetXml: string): string => strFromU8(rebuild(sheetXml)[PATH]);
const sheet = (rows: string): string => `<worksheet><sheetData>${rows}</sheetData></worksheet>`;

const FAR_CELLS = 100_000 * 16_384;

describe('rebuildSheets', () => {
  it('writes only the cells that have content, each with its address, style and type', () => {
    const rows =
      '<row r="2" spans="1:3" s="4" x14ac:dyDescent="0.25"><c r="A2" s="1"/><c r="C2" s="2" t="s" cm="1"><v>0</v></c></row>' +
      '<row r="4"><c r="B4"><f>1+1</f><v>2</v></c></row>';
    const xml = `<worksheet><dimension ref="A1:XFD9"/><sheetData>${rows}</sheetData><mergeCells/></worksheet>`;

    expect(rebuiltXml(xml)).toBe(
      sheet(
        '<row r="2"><c r="C2" s="2" t="s"><v>0</v></c></row>' +
          '<row r="4"><c r="B4"><f>1+1</f><v>2</v></c></row>',
      ),
    );
  });

  it.each([
    ['a row without cells', '<row r="1048576"/>'],
    ['a row that is opened and closed', '<row r="1048576"></row>'],
    ['a styled cell', '<row r="1048576"><c r="XFD1048576" s="1"/></row>'],
    ['a cell that is opened and closed', '<row r="1048576"><c r="A1048576" s="1"></c></row>'],
    ['an empty value', '<row r="1048576"><c r="A1048576" t="s"><v></v></c></row>'],
    ['a formula without a result', '<row r="1048576"><c r="A1048576"><f>A1</f></c></row>'],
  ])('leaves out %s', (_, row) => {
    expect(rebuiltXml(sheet(row))).toBe(sheet(''));
  });

  it('writes the addresses that the file leaves out', () => {
    const row = '<row><c><v>1</v></c><c/><c><v>2</v></c></row>';
    const rows = `${row}<row/>${row}<row><c r="AA9"><v>3</v></c><c><v>4</v></c></row>`;

    expect(rebuiltXml(sheet(rows))).toBe(
      sheet(
        '<row r="1"><c r="A1"><v>1</v></c><c r="C1"><v>2</v></c></row>' +
          '<row r="3"><c r="A3"><v>1</v></c><c r="C3"><v>2</v></c></row>' +
          '<row r="9"><c r="AA9"><v>3</v></c><c r="AB9"><v>4</v></c></row>',
      ),
    );
  });

  it('writes an error as text, so that the library keeps it', () => {
    const rows = '<row r="1"><c r="A1" t="e"><f>1/0</f><v>#DIV/0!</v></c></row>';

    expect(rebuiltXml(sheet(rows))).toBe(sheet(rows.replace('t="e"', 't="str"')));
  });

  it('keeps the files that hold no sheet, also when a text names sheetData', () => {
    const files = {
      'a.xml': strToU8('<a/>'),
      'b.xml': strToU8('<sst><t>&lt;sheetData></t></sst>'),
    };

    expect(rebuildSheets(files, UNLIMITED)).toEqual(files);
  });

  it.each([
    [
      'a link to another workbook',
      '<externalLink><sheetData/><sheetData sheetId="1"/></externalLink>',
    ],
    [
      'a prefix',
      '<x:externalLink><x:sheetData><x:row r="9999999"/></x:sheetData></x:externalLink>',
    ],
    ['a comment before the root', '<!-- --><worksheet><sheetData/></worksheet>'],
  ])('leaves out a file with sheet data that is not a plain worksheet: %s', (_, xml) => {
    expect(rebuild(xml)).toEqual({});
  });

  it('adds up the grids of the worksheets, wherever they are', () => {
    const xml = strToU8(sheet('<row r="2"><c r="A2"/><c r="B2"><v>1</v></c></row>'));
    const files = { 'xl/worksheets/sheet1.xml': xml, 'odd/place.xml': xml };

    expect(Object.keys(rebuildSheets(files, 8))).toHaveLength(2);
    expect(() => rebuildSheets(files, 7)).toThrow(WorkbookTooBigError);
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
    expect(() => rebuild(sheet(rows), FAR_CELLS)).not.toThrow();
    expect(() => rebuild(sheet(rows), FAR_CELLS - 1)).toThrow(WorkbookTooBigError);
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
    ['rows out of order', '<row r="2"/><row r="1"/>'],
    ['cells out of order', '<row r="1"><c r="B1"/><c r="A1"/></row>'],
    ['a cell inside a cell', '<row r="1"><c r="A1"><c r="B1"/></c></row>'],
    ['a cell outside a row', '<c r="A1"/>'],
    ['a type written with an entity', '<row r="1"><c r="A1" t="&#101;"><v>1</v></c></row>'],
    ['two types in one cell', '<row r="1"><c r="A1" t="n" x:t="e"><v>1</v></c></row>'],
    ['a row that is not closed', '<row r="1">'],
    ['a second sheetData', '</sheetData><sheetData><row r="1"/>'],
  ])('throws for %s', (_, rows) => {
    expect(() => rebuild(sheet(rows))).toThrow();
  });

  it('reads a file that starts with megabytes of spaces', () => {
    const spaces = ' '.repeat(SPACES);

    expect(rebuild(`${spaces}<sheetData/>`)).toEqual({});
  });

  describe('with a long token in a file without sheet data', () => {
    const LONG = MAX_TAG_BYTES + 1;

    it.each([
      ['a tag', `<z ${'a="" '.repeat(LONG / 5)}/>`],
      ['a tag with > in its values', `<z ${'a=">" '.repeat(LONG / 6)}/>`],
      ['a declaration', `<!DOCTYPE ${'"" '.repeat(LONG / 3)}>`],
      ['a comment', `<!--${'<a>'.repeat(LONG / 3)}-->`],
      ['a CDATA section', `<![CDATA[${'<a>'.repeat(LONG / 3)}]]>`],
      ['an instruction', `<?z ${'<a>'.repeat(LONG / 3)}?>`],
      ['a text', 'x'.repeat(LONG)],
      ['a tag without an end', `<z ${'a="" '.repeat(LONG / 5)}`],
      ['a value without an end', `<z a="${'>'.repeat(LONG)}`],
    ])('leaves the file out for %s', (_, token) => {
      expect(rebuild(`<worksheet>${token}</worksheet>`)).toEqual({});
    });

    it('keeps a big file of short tokens', () => {
      const tokens = '<a b=">">text</a><!-- < --><![CDATA[<]]><?z ?>'.repeat(20_000);
      const files = { [PATH]: strToU8(`<!DOCTYPE a><sst>${tokens}</sst>`) };

      expect(rebuildSheets(files, UNLIMITED)).toEqual(files);
    });
  });

  it('leaves a UTF-16 sheet as it is, because the library cannot read it either', () => {
    const files = { [PATH]: Buffer.from(`\uFEFF${sheet('<row r="9999999"/>')}`, 'utf16le') };

    expect(rebuildSheets(files, 0)).toEqual(files);
  });
});
