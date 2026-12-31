const LINE_END = /\r?$/;

/**
 * Adds the commas that the short rows leave out, or gives null when they are over `maxAdded`.
 * `csv-parse` can accept short rows too, but it builds an error for each one: about 30 s for 5 MB.
 */
export const completeRows = (text: string, maxAdded: number): string | null => {
  let headerCommas: number | undefined;
  let commas = 0;
  let isQuoted = false;
  let added = 0;

  const completeLine = (line: string): string => {
    const isBlank = !isQuoted && (line === '' || line === '\r');
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '"') {
        isQuoted = !isQuoted;
      } else if (line[i] === ',' && !isQuoted) {
        commas++;
      }
    }
    if (isQuoted || isBlank) {
      return line;
    }
    headerCommas ??= commas;
    const missing = Math.max(headerCommas - commas, 0);
    commas = 0;
    added += missing;
    return missing === 0 || added > maxAdded
      ? line
      : line.replace(LINE_END, (end) => ','.repeat(missing) + end);
  };

  const lines = text.split('\n').map(completeLine);
  return added > maxAdded ? null : lines.join('\n');
};
