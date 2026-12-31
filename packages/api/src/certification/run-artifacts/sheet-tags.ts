import { WorkbookTooBigError } from './workbook-too-big-error';

export type SheetTag = {
  name: string;
  attributes: string;
  isClosing: boolean;
  isSelfClosing: boolean;
  textBefore: string;
  start: number;
  end: number;
};

export const MAX_TAG_BYTES = 256 * 1024;
const MAX_BYTES_PER_CHARACTER = 3;

const PROLOG = /^\s*<\?xml[^<>?]*\?>/;
// Bounded and with an optional end, so that a long tag still matches and can be measured.
const TAG = `([^<]*)(<(/?)([^\\s/>"'=!?<]{1,${MAX_TAG_BYTES}})((?:[^"'<>]|"[^"]*"|'[^']*'){0,${MAX_TAG_BYTES}})(>?))`;

const localName = (name: string): string => name.slice(name.indexOf(':') + 1);

const isTooLong = (tag: string): boolean =>
  tag.length * MAX_BYTES_PER_CHARACTER > MAX_TAG_BYTES && Buffer.byteLength(tag) > MAX_TAG_BYTES;

/**
 * Reads less XML than `read-excel-file` does and throws for the rest (comments, CDATA, open
 * quotes), so that the two never understand a sheet differently.
 */
export function* readTags(xml: string): Generator<SheetTag> {
  const pattern = new RegExp(TAG, 'y');
  let position = PROLOG.exec(xml)?.[0].length ?? 0;
  pattern.lastIndex = position;
  for (let match = pattern.exec(xml); match; match = pattern.exec(xml)) {
    position = pattern.lastIndex;
    const [, textBefore, tag, slash, name, attributes, end] = match;
    if (isTooLong(tag)) {
      throw new WorkbookTooBigError();
    }
    if (!end) {
      throw new Error('A tag has no end');
    }
    yield {
      name: localName(name),
      attributes,
      isClosing: slash !== '',
      isSelfClosing: attributes.endsWith('/'),
      textBefore,
      start: position - tag.length,
      end: position,
    };
  }
  if (xml.includes('<', position)) {
    throw new Error('Part of the XML is not a plain tag');
  }
}
