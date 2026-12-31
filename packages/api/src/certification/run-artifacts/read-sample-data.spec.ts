import 'reflect-metadata';
import { CERT_ARTIFACT_MESSAGES } from '@edanalytics/models';
import { MAX_ADDED_CELLS, readSampleData } from './read-sample-data';

const readCsv = (content: string | Buffer, fileName = 'ela.csv') =>
  readSampleData({ fileName, content: Buffer.from(content as string) });

const refusal = (...problems: string[]) => ({ ok: false, problems });
const table = (columns: string[], rows: string[][]) => ({ ok: true, content: { columns, rows } });

describe('readSampleData', () => {
  it('leaves the byte order mark out of the first column name', () => {
    expect(readCsv('\uFEFFStudent ID,Score\n1,800\n')).toEqual(
      table(['Student ID', 'Score'], [['1', '800']]),
    );
  });

  it.each([
    ['CRLF', 'a,b\r\n1,2\r\n3,4\r\n'],
    ['LF', 'a,b\n1,2\n3,4\n'],
    ['mixed', 'a,b\n1,2\r\n3,4\n'],
  ])('reads %s line endings', (_, content) => {
    expect(readCsv(content)).toEqual(
      table(
        ['a', 'b'],
        [
          ['1', '2'],
          ['3', '4'],
        ],
      ),
    );
  });

  it('reads quoted commas and line breaks', () => {
    expect(readCsv('a,b\n"x,y","1\n2"\n')).toEqual(table(['a', 'b'], [['x,y', '1\n2']]));
  });

  it('reads Windows-1252 when the bytes are not UTF-8', () => {
    const content = Buffer.concat([Buffer.from('a\n'), Buffer.from([0x4d, 0xf1, 0x92])]);

    expect(readCsv(content)).toEqual(table(['a'], [['Mñ’']]));
  });

  it('keeps both columns when a name is repeated', () => {
    expect(readCsv('Student ID,Student ID\n1,2\n')).toEqual(
      table(['Student ID', 'Student ID'], [['1', '2']]),
    );
  });

  it('trims column names and leaves cells as they are', () => {
    expect(readCsv(' a ,b\n x ,2\n')).toEqual(table(['a', 'b'], [[' x ', '2']]));
  });

  it('completes the rows whose last commas Excel left out', () => {
    const fullRows = Array.from({ length: 16 }, (_, i) => `${i},x,`);
    const shortRows = ['16,x', '17,x'];

    expect(readCsv(['a,b,c', ...fullRows, ...shortRows, ''].join('\r\n'))).toEqual(
      table(
        ['a', 'b', 'c'],
        Array.from({ length: 18 }, (_, i) => [`${i}`, 'x', '']),
      ),
    );
  });

  it.each([
    ['between full rows', 'a,b,c\n1,2,3\n4\n7,8,9\n', ['4', '', '']],
    ['with a quoted comma', 'a,b,c\n1,2,3\n"4,5"\n7,8,9\n', ['4,5', '', '']],
    ['with quotes in a cell', 'a,b,c\n1,2,3\n"4 ""x"", y"\n7,8,9\n', ['4 "x", y', '', '']],
    [
      'with a quoted line break',
      'a,b,c\r\n1,2,3\r\n4,"5\r\n\r\n6"\r\n7,8,9',
      ['4', '5\r\n\r\n6', ''],
    ],
  ])('completes a short row %s', (_, content, completed) => {
    expect(readCsv(content)).toEqual(
      table(['a', 'b', 'c'], [['1', '2', '3'], completed, ['7', '8', '9']]),
    );
  });

  it('completes a last row that has no line break', () => {
    expect(readCsv('\n\na,b\n1')).toEqual(table(['a', 'b'], [['1', '']]));
  });

  it('refuses short rows that would grow far beyond the file', () => {
    const columns = 10_001;
    const header = `a${','.repeat(columns - 1)}\n`;
    const rows = (count: number) => '1\n'.repeat(count);
    const mostRows = MAX_ADDED_CELLS / (columns - 1);

    expect(readCsv(header + rows(mostRows + 1))).toEqual(
      refusal(CERT_ARTIFACT_MESSAGES.sampleExpandsTooBig),
    );
  });

  it.each([
    ['a long row', 'a,b\n1,2\n1,2,3\n4,5\n', 3],
    ['a long row with an empty last cell', 'a,b\n1,2,\n', 2],
    ['a long row after a short row', 'a,b,c\r\n1\r\n1,2,3,4\r\n', 3],
    ['a long row after a blank line', 'a,b\n\n1,2\n\n1,2,3\n', 5],
    ['a long row after a quoted line break', 'a,b\r\n"x\r\ny",2\r\n1,2,3\r\n', 4],
    ['a long row that has a line break', 'a,b\n1,2\n"x\ny",2,3\n4,5\n', 3],
    ['a long row after an accented letter', 'é,b\n1,2\n1,2,3\n', 3],
  ])('refuses %s with its line', (_, content, line) => {
    expect(readCsv(content)).toEqual(refusal(CERT_ARTIFACT_MESSAGES.sampleRowLength(line)));
  });

  it.each([
    ['in the last row', 'a,b\n"1,2'],
    ['before more rows', 'a,b\n"1,2\n3,4\n5,6\n'],
    ['of a short row', 'a,b,c\n1,"2\n3,4\n'],
  ])('refuses an unclosed quote on line 2 %s', (_, content) => {
    expect(readCsv(content)).toEqual(refusal(CERT_ARTIFACT_MESSAGES.sampleUnreadable(2)));
  });

  it.each([
    ['0 bytes', '', CERT_ARTIFACT_MESSAGES.empty],
    ['only blank headers', ' ,\n1,2\n', CERT_ARTIFACT_MESSAGES.sampleNoColumns],
    ['only blank lines', '\n\n', CERT_ARTIFACT_MESSAGES.sampleNoColumns],
    ['only a header', 'a,b,c\n', CERT_ARTIFACT_MESSAGES.sampleNoRows],
    ['a header and empty rows', 'a,b,c\n,,\n , ,\n', CERT_ARTIFACT_MESSAGES.sampleNoRows],
    ['a header and short empty rows', 'a,b,c\n,\n""\n', CERT_ARTIFACT_MESSAGES.sampleNoRows],
  ])('refuses a file with %s', (_, content, problem) => {
    expect(readCsv(content)).toEqual(refusal(problem));
  });

  it('drops blank lines and empty rows between data', () => {
    expect(readCsv('a,b\n1,2\n\n,\n3,4\n')).toEqual(
      table(
        ['a', 'b'],
        [
          ['1', '2'],
          ['3', '4'],
        ],
      ),
    );
  });

  it.each([
    ['ela.xlsx', 'a,b\n1,2\n'],
    ['ela.XLS', 'a,b\n1,2\n'],
    ['zip.csv', 'PK\x03\x04'],
    ['old.csv', Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1])],
  ])('refuses the Excel file %s', (fileName, content) => {
    expect(readCsv(content, fileName)).toEqual(
      refusal(CERT_ARTIFACT_MESSAGES.sampleIsExcel(fileName)),
    );
  });

  it.each([
    ['another extension', 'ela.txt', 'a,b\n1,2\n'],
    ['a renamed PDF', 'ela.csv', '%PDF-1.7'],
    ['a NUL byte', 'ela.csv', 'a,b\n1,\0\n'],
  ])('refuses %s', (_, fileName, content) => {
    expect(readCsv(content, fileName)).toEqual(refusal(CERT_ARTIFACT_MESSAGES.sampleType));
  });

  it('accepts the extension in capitals', () => {
    expect(readCsv('a\n1\n', 'ELA.CSV')).toEqual(table(['a'], [['1']]));
  });
});
