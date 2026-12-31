import 'reflect-metadata';
import { CERT_ARTIFACT_MESSAGES, listAssessments } from '@edanalytics/models';
import { strToU8, zipSync } from 'fflate';
import { MAX_EXPANDED_BYTES, MAX_WORKBOOK_CELLS, readWorkbook } from './read-workbook';
import { MAX_TAG_BYTES } from './xml-tokens';

type Cell = string | number | boolean | Date | null;
type Sheets = Record<string, Cell[][]>;

const RELATIONSHIPS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const DATE_STYLE = 1;
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const escapeXml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

const toCellXml = (cell: Cell, column: number, row: number): string => {
  const ref = `${String.fromCharCode(65 + column)}${row + 1}`;
  if (cell === null) return '';
  if (cell instanceof Date) {
    const serial = (cell.getTime() - EXCEL_EPOCH) / MS_PER_DAY;
    return `<c r="${ref}" s="${DATE_STYLE}"><v>${serial}</v></c>`;
  }
  if (typeof cell === 'number') return `<c r="${ref}"><v>${cell}</v></c>`;
  if (typeof cell === 'boolean') return `<c r="${ref}" t="b"><v>${cell ? 1 : 0}</v></c>`;
  return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(cell)}</t></is></c>`;
};

const toSheetXml = (rows: Cell[][]): string => {
  const rowsXml = rows.map(
    (cells, row) =>
      `<row r="${row + 1}">${cells.map((cell, column) => toCellXml(cell, column, row)).join('')}</row>`,
  );
  return `<worksheet><sheetData>${rowsXml.join('')}</sheetData></worksheet>`;
};

const buildWorkbook = (sheets: Sheets, extraFiles: Record<string, Uint8Array> = {}): Buffer => {
  const names = Object.keys(sheets);
  const sheetTags = names.map(
    (name, i) => `<sheet name="${escapeXml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
  );
  const relationshipTags = names.map(
    (_, i) =>
      `<Relationship Id="rId${i + 1}" Type="${RELATIONSHIPS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
  );
  const files: Record<string, Uint8Array> = {
    'xl/workbook.xml': strToU8(
      `<workbook xmlns:r="${RELATIONSHIPS}"><sheets>${sheetTags.join('')}</sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `<Relationships>${relationshipTags.join('')}</Relationships>`,
    ),
    'xl/styles.xml': strToU8(
      '<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="14" applyNumberFormat="1"/></cellXfs></styleSheet>',
    ),
  };
  names.forEach((name, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(toSheetXml(sheets[name]));
  });
  return Buffer.from(zipSync({ ...files, ...extraFiles }));
};

const ED_FI_NAME = 'Ed-Fi ODS/API Element Complete Name';
const ASSESSMENTS_HEADER = ['Assessment Type', 'Description'];
const ELEMENTS_HEADER = ['Assessment Type', 'Element', 'Data Type', ED_FI_NAME, null];
const ELEMENT_ROW = ['ELA', 'Student ID', 'string', 'studentUniqueId', null];

const assessmentsSheet = (...names: Cell[]): Cell[][] => [
  ASSESSMENTS_HEADER,
  ...names.map((name) => [name, null]),
];

const templateSheets = (overrides: Sheets = {}): Sheets => ({
  Assessments: assessmentsSheet('ELA'),
  ElementDefinitions: [ELEMENTS_HEADER, ELEMENT_ROW],
  ...overrides,
});

const readSheets = (sheets: Sheets) =>
  readWorkbook({ fileName: 'mapping.xlsx', content: buildWorkbook(sheets) });

const readContent = async (sheets: Sheets) => {
  const result = await readSheets(sheets);
  if (result.ok === false) {
    throw new Error(result.problems.join(' '));
  }
  return result.content;
};

const refusal = (...problems: string[]) => ({ ok: false, problems });

describe('readWorkbook', () => {
  it.each([
    [['Reading Benchmark']],
    [['ELA Diagnostic', 'Math Diagnostic']],
    [['ELA', 'Math', 'Science']],
  ])('reads the assessments %j in order', async (names) => {
    const content = await readContent(templateSheets({ Assessments: assessmentsSheet(...names) }));

    expect(listAssessments(content)).toEqual(names);
  });

  it.each<[string, Sheets, string[]]>([
    [
      'no ElementDefinitions sheet',
      { Assessments: assessmentsSheet('ELA') },
      ['The workbook has no "ElementDefinitions" sheet.'],
    ],
    [
      'no Data Type column',
      templateSheets({ ElementDefinitions: [['Assessment Type', 'Element', ED_FI_NAME]] }),
      ['The "ElementDefinitions" sheet has no "Data Type" column.'],
    ],
    [
      'no assessment',
      templateSheets({ Assessments: assessmentsSheet() }),
      ['The "Assessments" sheet lists no assessment.'],
    ],
    [
      'the same assessment twice',
      templateSheets({ Assessments: assessmentsSheet('ELA', 'ELA') }),
      ['The "Assessments" sheet lists "ELA" more than once.'],
    ],
    [
      'the same assessment in another case',
      templateSheets({ Assessments: assessmentsSheet('ELA', 'ela ') }),
      [CERT_ARTIFACT_MESSAGES.repeatedAssessment('ELA')],
    ],
    [
      'the same assessment with other inner whitespace',
      templateSheets({ Assessments: assessmentsSheet('Reading Grade 3', 'Reading\nGrade  3') }),
      [CERT_ARTIFACT_MESSAGES.repeatedAssessment('Reading Grade 3')],
    ],
    [
      'the same assessment three times',
      templateSheets({ Assessments: assessmentsSheet('Ela', 'ELA', 'ela') }),
      [CERT_ARTIFACT_MESSAGES.repeatedAssessment('Ela')],
    ],
    [
      'no Assessments sheet and no Element column',
      { ElementDefinitions: [['Assessment Type', 'Data Type', ED_FI_NAME]] },
      [
        CERT_ARTIFACT_MESSAGES.noSheet('Assessments'),
        CERT_ARTIFACT_MESSAGES.noColumn('ElementDefinitions', 'Element'),
      ],
    ],
    [
      'no Assessment Type column in Assessments',
      templateSheets({ Assessments: [['Description'], ['Reading']] }),
      [CERT_ARTIFACT_MESSAGES.noColumn('Assessments', 'Assessment Type')],
    ],
    [
      'an assessment name of 256 characters',
      templateSheets({ Assessments: assessmentsSheet('x'.repeat(256)) }),
      [CERT_ARTIFACT_MESSAGES.assessmentNameTooLong],
    ],
    [
      'a repeated name over 255 characters',
      templateSheets({ Assessments: assessmentsSheet('x'.repeat(256), 'x'.repeat(256)) }),
      [CERT_ARTIFACT_MESSAGES.assessmentNameTooLong],
    ],
    [
      'list problems and a missing column',
      templateSheets({
        Assessments: assessmentsSheet('ELA', 'ELA', 'x'.repeat(256)),
        ElementDefinitions: [['Assessment Type', 'Element', ED_FI_NAME]],
      }),
      [
        CERT_ARTIFACT_MESSAGES.repeatedAssessment('ELA'),
        CERT_ARTIFACT_MESSAGES.assessmentNameTooLong,
        CERT_ARTIFACT_MESSAGES.noColumn('ElementDefinitions', 'Data Type'),
      ],
    ],
  ])('refuses a workbook with %s', async (_, sheets, problems) => {
    expect(await readSheets(sheets)).toEqual(refusal(...problems));
  });

  it('accepts an assessment name of 255 characters', async () => {
    const name = 'x'.repeat(255);
    const content = await readContent(templateSheets({ Assessments: assessmentsSheet(name) }));

    expect(listAssessments(content)).toEqual([name]);
  });

  it('finds sheets and columns ignoring case and outer spaces', async () => {
    const content = await readContent({
      Assessments: assessmentsSheet('ELA'),
      ' elementdefinitions ': [
        ['Assessment Type', 'Element', ' DATA type ', ED_FI_NAME],
        ['ELA', 'Student ID', 'string', 'studentUniqueId'],
      ],
    });

    expect(content.ElementDefinitions).toEqual({
      columns: ['Assessment Type', 'Element', 'DATA type', ED_FI_NAME],
      rows: [['ELA', 'Student ID', 'string', 'studentUniqueId']],
    });
  });

  it('leaves out sheets that are not in the template', async () => {
    const content = await readContent(templateSheets({ Notes: [['a'], ['b']] }));

    expect(Object.keys(content)).toEqual(['Assessments', 'ElementDefinitions']);
  });

  it('keeps the optional template sheets', async () => {
    const content = await readContent(templateSheets({ Product: [['Name'], ['i-Test']] }));

    expect(content.Product).toEqual({ columns: ['Name'], rows: [['i-Test']] });
  });

  it('keeps extra columns, the column without a header and repeated elements', async () => {
    const descriptor = '"a": "b"';
    const row = ['ELA', 'Student ID', 'string', 'studentUniqueId', descriptor, 'note'];
    const content = await readContent(
      templateSheets({ ElementDefinitions: [[...ELEMENTS_HEADER, 'Extra'], row, row] }),
    );

    expect(content.ElementDefinitions).toEqual({
      columns: ['Assessment Type', 'Element', 'Data Type', ED_FI_NAME, '', 'Extra'],
      rows: [row, row],
    });
  });

  it('turns every cell into text', async () => {
    const content = await readContent(
      templateSheets({
        Product: [
          ['Number', 'Boolean', 'Date', 'Empty', 'Last'],
          [800, true, new Date('2026-01-05T00:00:00.000Z'), null, 'x'],
        ],
      }),
    );

    expect(content.Product?.rows).toEqual([['800', 'true', '2026-01-05T00:00:00.000Z', '', 'x']]);
  });

  it('gives every row one cell for each column', async () => {
    const content = await readContent(templateSheets({ Product: [['a', 'b', 'c'], ['1']] }));

    expect(content.Product?.rows).toEqual([['1', '', '']]);
  });

  it('keeps a row without an assessment name but does not list it', async () => {
    const content = await readContent(
      templateSheets({ Assessments: [ASSESSMENTS_HEADER, ['ELA', null], [null, 'A note']] }),
    );

    expect(content.Assessments?.rows).toEqual([
      ['ELA', ''],
      ['', 'A note'],
    ]);
    expect(listAssessments(content)).toEqual(['ELA']);
  });

  it('drops empty rows between data', async () => {
    const content = await readContent(
      templateSheets({ Assessments: assessmentsSheet('ELA', null, '  ', 'Math') }),
    );

    expect(content.Assessments?.rows).toEqual([
      ['ELA', ''],
      ['Math', ''],
    ]);
  });

  it('accepts the extension in capitals', async () => {
    const result = await readWorkbook({
      fileName: 'MAPPING.XLSX',
      content: buildWorkbook(templateSheets()),
    });

    expect(result.ok).toBe(true);
  });

  it.each([
    ['0 bytes', 'mapping.xlsx', Buffer.alloc(0), CERT_ARTIFACT_MESSAGES.empty],
    [
      'the .xls signature',
      'mapping.xlsx',
      Buffer.from([0xd0, 0xcf, 0x11, 0xe0]),
      CERT_ARTIFACT_MESSAGES.workbookType,
    ],
    ['a renamed PDF', 'mapping.xlsx', Buffer.from('%PDF-1.7'), CERT_ARTIFACT_MESSAGES.workbookType],
    [
      'an .xlsx renamed .csv',
      'mapping.csv',
      buildWorkbook(templateSheets()),
      CERT_ARTIFACT_MESSAGES.workbookType,
    ],
    [
      'only a zip signature',
      'mapping.xlsx',
      Buffer.from('PK\x03\x04junk'),
      CERT_ARTIFACT_MESSAGES.workbookUnreadable,
    ],
    [
      'a zip that has no workbook',
      'mapping.xlsx',
      Buffer.from(zipSync({ 'note.txt': strToU8('hello') })),
      CERT_ARTIFACT_MESSAGES.workbookUnreadable,
    ],
    [
      'a character that the database cannot store',
      'mapping.xlsx',
      buildWorkbook(templateSheets({ Product: [['Name'], ['_x0000_']] })),
      CERT_ARTIFACT_MESSAGES.workbookUnreadable,
    ],
    [
      'half of a surrogate pair',
      'mapping.xlsx',
      buildWorkbook(templateSheets({ Product: [['Name'], ['_xD800_']] })),
      CERT_ARTIFACT_MESSAGES.workbookUnreadable,
    ],
    [
      'content over the expanded limit',
      'mapping.xlsx',
      buildWorkbook(templateSheets(), { 'xl/big.xml': new Uint8Array(MAX_EXPANDED_BYTES) }),
      CERT_ARTIFACT_MESSAGES.workbookExpandsTooBig,
    ],
  ])('refuses a file with %s', async (_, fileName, content, problem) => {
    expect(await readWorkbook({ fileName, content })).toEqual(refusal(problem));
  });

  describe('with sheets written as XML', () => {
    const PRODUCT_SHEET = 'xl/worksheets/sheet3.xml';

    const readProductXml = (
      sheetXml: string | Buffer,
      extraFiles: Record<string, Uint8Array> = {},
    ) =>
      readWorkbook({
        fileName: 'mapping.xlsx',
        content: buildWorkbook(templateSheets({ Product: [] }), {
          ...extraFiles,
          [PRODUCT_SHEET]: typeof sheetXml === 'string' ? strToU8(sheetXml) : sheetXml,
        }),
      });

    const sheetXml = (rows: string) => `<worksheet><sheetData>${rows}</sheetData></worksheet>`;
    const textCell = (attributes: string) => `<c ${attributes} t="inlineStr"><is><t>x</t></is></c>`;

    const HEADER = `<row r="1">${textCell('r="A1"')}${textCell('r="B1"')}</row>`;

    it.each([
      ['an error', '<c r="A2" t="e"><f>VLOOKUP(1,2,3)</f><v>#N/A</v></c>', '#N/A'],
      ['the text of a formula', '<c r="A2" t="str"><f>B1&amp;"y"</f><v>xy</v></c>', 'xy'],
      [
        'the number of a formula',
        '<c r="A2"><f>0.1+0.2</f><v>0.30000000000000004</v></c>',
        '0.30000000000000004',
      ],
    ])('keeps %s', async (_, cell, text) => {
      expect(await readProductXml(sheetXml(`${HEADER}<row r="2">${cell}</row>`))).toMatchObject({
        ok: true,
        content: { Product: { columns: ['x', 'x'], rows: [[text, '']] } },
      });
    });

    it.each([
      ['an empty last row', '<row r="1048576" customFormat="false" ht="12.8"/>'],
      ['a styled empty cell in the last row', '<row r="1048576"><c r="XFD1048576" s="1"/></row>'],
      [
        'many empty rows',
        Array.from({ length: 100_000 }, (_, i) => `<row r="${i + 9}"/>`).join(''),
      ],
    ])('accepts a small sheet with %s', async (_, rows) => {
      expect(await readProductXml(sheetXml(HEADER + rows))).toMatchObject({
        ok: true,
        content: { Product: { columns: ['x', 'x'], rows: [] } },
      });
    });

    it.each([
      ['missing', '<row r="2">'],
      ['empty', '<row r="1"/><row r="2">'],
    ])('finds no column when the first row is %s', async (_, rowStart) => {
      const assessments = `${rowStart}<c r="A2" t="inlineStr"><is><t>Assessment Type</t></is></c></row>`;

      expect(
        await readWorkbook({
          fileName: 'mapping.xlsx',
          content: buildWorkbook(templateSheets(), {
            'xl/worksheets/sheet1.xml': strToU8(sheetXml(assessments)),
          }),
        }),
      ).toEqual(refusal(CERT_ARTIFACT_MESSAGES.noColumn('Assessments', 'Assessment Type')));
    });

    const cachedSheets = (rows: string) =>
      strToU8(
        `<externalLink><externalBook><sheetDataSet><sheetData sheetId="0">${rows}</sheetData><sheetData sheetId="1"/></sheetDataSet></externalBook></externalLink>`,
      );

    it('accepts links to another workbook', async () => {
      const result = await readProductXml(sheetXml(HEADER), {
        'xl/externalLinks/externalLink1.xml': cachedSheets(
          '<row r="1"><cell r="A1"><v>1</v></cell></row>',
        ),
      });

      expect(result).toMatchObject({ ok: true });
    });

    it('refuses a worksheet dressed as a link to another workbook', async () => {
      const far = `<row r="1">${textCell('r="XFD1"')}</row><row r="100000">${textCell('r="A100000"')}</row>`;

      expect(await readProductXml(Buffer.from(cachedSheets(far)))).toEqual(
        refusal(CERT_ARTIFACT_MESSAGES.workbookUnreadable),
      );
    });

    it.each([
      [
        'plain',
        `<row r="1">${textCell('r="XFD1"')}</row><row r="100000">${textCell('r="A100000"')}</row>`,
      ],
      [
        'in single quotes',
        `<row r='1'>${textCell("r='XFD1'")}</row><row r='100000'>${textCell("r='A100000'")}</row>`,
      ],
      [
        'with prefixes',
        `<row z:r="1">${textCell('z:r="XFD1"')}</row><row z:r="100000">${textCell('z:r="A100000"')}</row>`,
      ],
    ])('refuses two far cells, %s', async (_, rows) => {
      expect(await readProductXml(sheetXml(rows))).toEqual(
        refusal(CERT_ARTIFACT_MESSAGES.workbookExpandsTooBig),
      );
    });

    it.each([
      ['an entity in the address', sheetXml(`<row r="1">${textCell('r="&#88;FD1"')}</row>`)],
      ['an endless row number', sheetXml('<row r="Infinity"/>')],
      ['a comment in a sheet', sheetXml('<!-- --><row r="1"/>')],
      ['a UTF-16 sheet', Buffer.from(`\uFEFF${sheetXml('<row r="9999999"/>')}`, 'utf16le')],
    ])('refuses %s', async (_, xml) => {
      expect(await readProductXml(xml)).toEqual(refusal(CERT_ARTIFACT_MESSAGES.workbookUnreadable));
    });

    it.each([
      ['letters', 'x'],
      ['spaces', ' '],
    ])('refuses a long shared string of %s that many cells use', async (_, character) => {
      const cells = Array.from(
        { length: 200 },
        (__, i) => `<row r="${i + 1}"><c r="A${i + 1}" t="s"><v>0</v></c></row>`,
      );
      const sharedStrings = `<sst><si><t>${character.repeat(200 * 1024)}</t></si></sst>`;

      expect(
        await readProductXml(sheetXml(cells.join('')), {
          'xl/sharedStrings.xml': strToU8(sharedStrings),
        }),
      ).toEqual(refusal(CERT_ARTIFACT_MESSAGES.workbookExpandsTooBig));
    });

    it('reads the real content when the headers declare 500 MB', async () => {
      const content = buildWorkbook(templateSheets());
      for (const [signature, sizeOffset] of [
        ['PK\x03\x04', 22],
        ['PK\x01\x02', 24],
      ] as const) {
        let header = content.indexOf(signature, 0, 'latin1');
        while (header !== -1) {
          content.writeUInt32LE(500_000_000, header + sizeOffset);
          header = content.indexOf(signature, header + 4, 'latin1');
        }
      }

      const result = await readWorkbook({ fileName: 'mapping.xlsx', content });

      expect(result.ok).toBe(true);
    });

    const readWithEntries = (entries: number) => {
      const ENTRIES_OF_THE_TEMPLATE = 5;
      const tinyFiles = Array.from({ length: entries - ENTRIES_OF_THE_TEMPLATE }, (_, i) => [
        `xl/tiny${i}.xml`,
        strToU8('<a/>'),
      ]);
      return readWorkbook({
        fileName: 'mapping.xlsx',
        content: buildWorkbook(templateSheets(), Object.fromEntries(tinyFiles)),
      });
    };

    it('accepts 500 entries', async () => {
      expect(await readWithEntries(500)).toMatchObject({ ok: true });
    });

    it('refuses 501 entries', async () => {
      expect(await readWithEntries(501)).toEqual(
        refusal(CERT_ARTIFACT_MESSAGES.workbookExpandsTooBig),
      );
    });

    it('refuses a grid over the cell limit', async () => {
      const rows = `<row r="${MAX_WORKBOOK_CELLS / 2 + 1}">${textCell(`r="B${MAX_WORKBOOK_CELLS / 2 + 1}"`)}</row>`;

      expect(await readProductXml(sheetXml(rows))).toEqual(
        refusal(CERT_ARTIFACT_MESSAGES.workbookExpandsTooBig),
      );
    });

    it.each([
      ['relationship', 'rId1'],
      ['file', 'rId3'],
    ])('refuses sheets that share one %s', async (_, relationshipId) => {
      const sheetTags = ['Assessments', 'ElementDefinitions', 'Product'].map(
        (name, i) => `<sheet name="${name}" r:id="${i === 2 ? relationshipId : `rId${i + 1}`}"/>`,
      );
      const relationshipTags = [1, 2, 1].map(
        (sheet, i) =>
          `<Relationship Id="rId${i + 1}" Type="${RELATIONSHIPS}/worksheet" Target="worksheets/sheet${sheet}.xml"/>`,
      );
      const content = buildWorkbook(templateSheets(), {
        'xl/workbook.xml': strToU8(`<workbook><sheets>${sheetTags.join('')}</sheets></workbook>`),
        'xl/_rels/workbook.xml.rels': strToU8(
          `<Relationships>${relationshipTags.join('')}</Relationships>`,
        ),
      });

      expect(await readWorkbook({ fileName: 'mapping.xlsx', content })).toEqual(
        refusal(CERT_ARTIFACT_MESSAGES.workbookUnreadable),
      );
    });

    it('refuses a sheet with a tag over the limit', async () => {
      const longTag = `<z a="${'x'.repeat(MAX_TAG_BYTES)}"/>`;

      expect(await readProductXml(sheetXml(longTag))).toEqual(
        refusal(CERT_ARTIFACT_MESSAGES.workbookExpandsTooBig),
      );
    });

    it('refuses a worksheet that hides a long tag by having no sheet data', async () => {
      const longTag = `<z ${'a="" '.repeat(2_000_000)}/>`;

      expect(await readProductXml(`<worksheet>${longTag}</worksheet>`)).toEqual(
        refusal(CERT_ARTIFACT_MESSAGES.workbookUnreadable),
      );
    });

    it.each(['xl/workbook.xml', 'xl/_rels/workbook.xml.rels'])(
      'refuses a workbook with a long comment in %s',
      async (path) => {
        const comment = strToU8(`<!--${'x'.repeat(MAX_TAG_BYTES)}-->`);

        expect(await readProductXml(sheetXml(HEADER), { [path]: comment })).toEqual(
          refusal(CERT_ARTIFACT_MESSAGES.workbookUnreadable),
        );
      },
    );

    it('accepts an image whose bytes look like a long tag', async () => {
      const image = new Uint8Array(MAX_TAG_BYTES * 2).fill(0x89);
      image[10] = '<'.charCodeAt(0);

      expect(
        await readProductXml(sheetXml(HEADER), { 'xl/media/image1.png': image }),
      ).toMatchObject({ ok: true, content: { Product: { columns: ['x', 'x'] } } });
    });

    it('refuses a file named like the prototype of an object', async () => {
      const content = buildWorkbook(templateSheets(), {
        __other__: strToU8('<a>'.repeat(10_000)),
      });
      const placeholder = Buffer.from('__other__');
      let position = content.indexOf(placeholder);
      while (position !== -1) {
        content.write('__proto__', position);
        position = content.indexOf(placeholder, position);
      }

      expect(await readWorkbook({ fileName: 'mapping.xlsx', content })).toEqual(
        refusal(CERT_ARTIFACT_MESSAGES.workbookUnreadable),
      );
    });

    it('refuses two files with the same name', async () => {
      const content = buildWorkbook(templateSheets({ Product: [['a'], ['1']] }));
      content.write('sheet1.xml', content.indexOf('sheet3.xml'));

      expect(await readWorkbook({ fileName: 'mapping.xlsx', content })).toEqual(
        refusal(CERT_ARTIFACT_MESSAGES.workbookUnreadable),
      );
    });
  });
});
