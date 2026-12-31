export const MAX_TAG_BYTES = 256 * 1024;
const MAX_BYTES_PER_CHARACTER = 3;

const DELIMITED_TOKENS = [
  { start: '<![CDATA[', end: ']]>' },
  { start: '<!--', end: '-->' },
  { start: '<?', end: '?>' },
];
const TAG_BREAK = /["'>]/g;

export const isTooLong = (token: string): boolean =>
  token.length * MAX_BYTES_PER_CHARACTER > MAX_TAG_BYTES &&
  Buffer.byteLength(token) > MAX_TAG_BYTES;

const findTagEnd = (xml: string, start: number): number => {
  TAG_BREAK.lastIndex = start;
  for (let match = TAG_BREAK.exec(xml); match; match = TAG_BREAK.exec(xml)) {
    if (match[0] === '>') {
      return match.index + 1;
    }
    const closingQuote = xml.indexOf(match[0], match.index + 1);
    if (closingQuote === -1) {
      return xml.length;
    }
    TAG_BREAK.lastIndex = closingQuote + 1;
  }
  return xml.length;
};

const findTokenEnd = (xml: string, start: number): number => {
  if (xml[start] !== '<') {
    const nextTag = xml.indexOf('<', start);
    return nextTag === -1 ? xml.length : nextTag;
  }
  const delimited = DELIMITED_TOKENS.find((token) => xml.startsWith(token.start, start));
  if (!delimited) {
    return findTagEnd(xml, start);
  }
  const end = xml.indexOf(delimited.end, start);
  return end === -1 ? xml.length : end + delimited.end.length;
};

/**
 * `read-excel-file` reads a sheet in pieces and starts an unfinished token again for each piece,
 * so its time grows with the square of the token's length. The tokens are split as it does.
 */
export const hasLongToken = (xml: string): boolean => {
  for (let start = 0; start < xml.length;) {
    const end = findTokenEnd(xml, start);
    if (isTooLong(xml.slice(start, end))) {
      return true;
    }
    start = end;
  }
  return false;
};
