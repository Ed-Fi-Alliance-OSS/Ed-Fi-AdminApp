import { Unzip, UnzipInflate } from 'fflate';

export type ZipFiles = Record<string, Uint8Array>;

const CHUNK_BYTES = 16 * 1024;
// As a key it replaces the prototype of a plain object, and `zipSync` then walks the file byte by byte.
const PROTOTYPE_KEY = '__proto__';

/** Null when the files go over a limit. The sizes that the zip declares are never used. */
export const expandZip = (
  zip: Buffer,
  { maxBytes, maxEntries }: { maxBytes: number; maxEntries: number },
): ZipFiles | null => {
  const chunksByName = new Map<string, Uint8Array[]>();
  let openFiles = 0;
  let expandedBytes = 0;

  const isOverLimit = () => expandedBytes > maxBytes || chunksByName.size > maxEntries;

  const unzip = new Unzip((file) => {
    if (isOverLimit()) {
      return;
    }
    if (chunksByName.has(file.name)) {
      throw new Error('Two files have the same name');
    }
    if (file.name === PROTOTYPE_KEY) {
      throw new Error('A file is named like the prototype of an object');
    }
    const chunks: Uint8Array[] = [];
    chunksByName.set(file.name, chunks);
    openFiles++;
    file.ondata = (error, chunk, isLast) => {
      if (error) {
        throw error;
      }
      expandedBytes += chunk.length;
      if (!isOverLimit()) {
        chunks.push(chunk);
      }
      if (isLast) {
        openFiles--;
      }
    };
    file.start();
  });
  unzip.register(UnzipInflate);

  for (let start = 0; start < zip.length && !isOverLimit(); start += CHUNK_BYTES) {
    const end = start + CHUNK_BYTES;
    unzip.push(zip.subarray(start, end), end >= zip.length);
  }

  if (isOverLimit()) {
    return null;
  }
  if (chunksByName.size === 0 || openFiles > 0) {
    throw new Error('Not a readable zip');
  }
  return Object.fromEntries(
    [...chunksByName].map(([name, chunks]) => [name, new Uint8Array(Buffer.concat(chunks))]),
  );
};
