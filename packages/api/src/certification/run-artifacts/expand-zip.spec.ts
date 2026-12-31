import { strFromU8, strToU8, Zip, ZipDeflate, zipSync } from 'fflate';
import { expandZip } from './expand-zip';

const LOCAL_HEADER = { signature: 'PK\x03\x04', sizeOffset: 22 };
const CENTRAL_HEADER = { signature: 'PK\x01\x02', sizeOffset: 24 };

const declareOriginalSize = (zip: Buffer, bytes: number): Buffer => {
  const forged = Buffer.from(zip);
  for (const { signature, sizeOffset } of [LOCAL_HEADER, CENTRAL_HEADER]) {
    forged.writeUInt32LE(bytes, forged.indexOf(signature, 0, 'latin1') + sizeOffset);
  }
  return forged;
};

const zipAsStream = (name: string, content: Uint8Array): Buffer => {
  const chunks: Uint8Array[] = [];
  const zip = new Zip((_, chunk) => chunks.push(chunk));
  const file = new ZipDeflate(name);
  zip.add(file);
  file.push(content, true);
  zip.end();
  return Buffer.concat(chunks);
};

const ZIP_OF_1000_BYTES = Buffer.from(
  zipSync({ 'a.xml': new Uint8Array(600), 'b.xml': new Uint8Array(400) }),
);

const limits = (maxBytes: number, maxEntries = 10) => ({ maxBytes, maxEntries });

describe('expandZip', () => {
  it('gives every file when together they fit the limit', () => {
    expect(expandZip(ZIP_OF_1000_BYTES, limits(1000))).toEqual({
      'a.xml': new Uint8Array(600),
      'b.xml': new Uint8Array(400),
    });
  });

  it('is null when the files together go over the limit', () => {
    expect(expandZip(ZIP_OF_1000_BYTES, limits(999))).toBeNull();
  });

  it('is null when there are more entries than the limit', () => {
    expect(expandZip(ZIP_OF_1000_BYTES, limits(1000, 2))).not.toBeNull();
    expect(expandZip(ZIP_OF_1000_BYTES, limits(1000, 1))).toBeNull();
  });

  it('stops at the entry limit without reading the rest of the zip', () => {
    const files = { 'a.xml': strToU8('one'), 'b.xml': strToU8('two'), c: new Uint8Array(100_000) };
    const cut = Buffer.from(zipSync(files, { level: 0 })).subarray(0, 50_000);

    expect(expandZip(cut, limits(200_000, 1))).toBeNull();
    expect(() => expandZip(cut, limits(200_000, 3))).toThrow();
  });

  it('counts the real bytes when the headers declare 100', () => {
    const zip = Buffer.from(zipSync({ 'a.xml': new Uint8Array(200_000) }));

    expect(expandZip(declareOriginalSize(zip, 100), limits(100_000))).toBeNull();
  });

  it('gives the real bytes when the headers declare 500 MB', () => {
    const zip = Buffer.from(zipSync({ 'a.xml': strToU8('real') }));

    expect(expandZip(declareOriginalSize(zip, 500_000_000), limits(1000))).toEqual({
      'a.xml': strToU8('real'),
    });
  });

  it('reads a zip that was written as a stream', () => {
    const files = expandZip(zipAsStream('a.xml', strToU8('streamed')), limits(1000));

    expect(strFromU8(files?.['a.xml'] ?? new Uint8Array())).toBe('streamed');
  });

  it('reads what the local headers name when the central directory disagrees', () => {
    const zip = Buffer.from(zipSync({ 'a.xml': strToU8('real') }));
    zip.write('z.xml', zip.lastIndexOf('a.xml'));

    expect(expandZip(zip, limits(1000))).toEqual({ 'a.xml': strToU8('real') });
  });

  it('throws when two files have the same name', () => {
    const zip = Buffer.from(zipSync({ 'a.xml': strToU8('one'), 'b.xml': strToU8('two') }));
    zip.write('a.xml', zip.indexOf('b.xml'));

    expect(() => expandZip(zip, limits(1000))).toThrow();
  });

  it('throws when a file is named like the prototype of an object', () => {
    const zip = Buffer.from(zipSync({ __other__: strToU8('one') }));
    zip.write('__proto__', zip.indexOf('__other__'));

    expect(() => expandZip(zip, limits(1000))).toThrow();
  });

  it.each(['constructor', 'toString', 'hasOwnProperty', '7', 'a/__proto__'])(
    'gives a file named %s like any other',
    (name) => {
      const zip = Buffer.from(zipSync({ 'a.xml': strToU8('one'), [name]: strToU8('two') }));

      expect(Object.entries(expandZip(zip, limits(1000)) ?? {})).toEqual(
        expect.arrayContaining([
          ['a.xml', strToU8('one')],
          [name, strToU8('two')],
        ]),
      );
    },
  );

  it.each([
    ['only a zip signature', Buffer.from('PK\x03\x04junk')],
    ['a zip that was cut', ZIP_OF_1000_BYTES.subarray(0, 40)],
  ])('throws for %s', (_, content) => {
    expect(() => expandZip(content, limits(1000))).toThrow();
  });
});
