import { readTags } from './sheet-tags';
import { WorkbookTooBigError } from './workbook-too-big-error';
import { MAX_TAG_BYTES } from './xml-tokens';

const scan = (xml: string) => [...readTags(xml)];

describe('readTags', () => {
  it('gives each tag with its local name and the text before it', () => {
    expect(scan('<?xml version="1.0"?>\n<x:v a=">">12</x:v><f/>')).toMatchObject([
      { name: 'v', attributes: ' a=">"', isClosing: false, isSelfClosing: false },
      { name: 'v', textBefore: '12', isClosing: true, isSelfClosing: false },
      { name: 'f', textBefore: '', isClosing: false, isSelfClosing: true },
    ]);
  });

  it.each([
    ['a comment', '<a><!-- b --></a>'],
    ['a CDATA section', '<a><![CDATA[1]]></a>'],
    ['an open quote', '<a b="1><c/></a>'],
    ['a tag without an end', '<a><b'],
  ])('throws for %s', (_, xml) => {
    expect(() => scan(xml)).toThrow();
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

      expect(scan(fillTo(MAX_TAG_BYTES, start, filler, end))).toHaveLength(1);
      expect(() => scan(fillTo(MAX_TAG_BYTES + step, start, filler, end))).toThrow(
        WorkbookTooBigError,
      );
    });

    it('refuses a long closing tag', () => {
      const row = `<row r="1">${fillTo(MAX_TAG_BYTES + 1, '</row', ' ', '>')}`;

      expect(() => scan(row)).toThrow(WorkbookTooBigError);
    });

    it('accepts a text up to the limit and refuses one more', () => {
      const text = 'x'.repeat(MAX_TAG_BYTES);

      expect(scan(`<v>${text}</v>`)).toHaveLength(2);
      expect(() => scan(`<v>${text}x</v>`)).toThrow(WorkbookTooBigError);
    });

    it('refuses a tag that is far over the limit', () => {
      const tag = fillTo(10_000_000, '<z ', 'a="" ', '/>');

      expect(() => scan(tag)).toThrow(WorkbookTooBigError);
    });
  });
});
