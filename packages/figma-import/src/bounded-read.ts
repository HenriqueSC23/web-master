import type { FileHandle } from 'node:fs/promises';
import { PayloadBoundaryError } from '@webmaster/contracts';

const CHUNK = 64 * 1024;

/**
 * Reads from an open handle until EOF, never holding more than `maxBytes + 1` bytes
 * of file content: a file that grows after any earlier stat is still cut off here.
 * Throws PayloadBoundaryError('payload-too-large') as soon as the limit is exceeded.
 */
export async function readBounded(handle: FileHandle, maxBytes: number): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  let total = 0;
  for (;;) {
    const want = Math.min(CHUNK, maxBytes + 1 - total);
    const buffer = Buffer.alloc(want);
    const { bytesRead } = await handle.read(buffer, 0, want, null);
    if (bytesRead === 0) break;
    total += bytesRead;
    if (total > maxBytes) throw new PayloadBoundaryError('payload-too-large', 'Payload exceeds the byte limit');
    chunks.push(bytesRead === want ? buffer : buffer.subarray(0, bytesRead));
  }
  return new Uint8Array(Buffer.concat(chunks, total));
}
