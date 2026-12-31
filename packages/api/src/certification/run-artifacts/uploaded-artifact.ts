export type UploadedArtifact = { fileName: string; content: Buffer };
export type ReadResult<T> = { ok: true; content: T } | { ok: false; problems: string[] };

const ZIP_SIGNATURE = Buffer.from('PK\x03\x04', 'latin1');
const XLS_SIGNATURE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0]);
const PDF_SIGNATURE = Buffer.from('%PDF-', 'latin1');

const startsWith = (content: Buffer, signature: Buffer): boolean =>
  content.subarray(0, signature.length).equals(signature);

export const isZip = (content: Buffer): boolean => startsWith(content, ZIP_SIGNATURE);
export const isXls = (content: Buffer): boolean => startsWith(content, XLS_SIGNATURE);
export const isPdf = (content: Buffer): boolean => startsWith(content, PDF_SIGNATURE);

export const refuse = (...problems: string[]): { ok: false; problems: string[] } => ({
  ok: false,
  problems,
});

export const hasText = (cells: string[]): boolean => cells.some((cell) => cell.trim() !== '');
