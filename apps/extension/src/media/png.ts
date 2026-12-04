/**
 * Recorte PNG da PoC: RGB/RGBA de 8 bits, sem entrelaçamento, animação, paleta ou texto/perfis.
 * Valida bytes próprios (não MIME/hash do remetente), estrutura/CRC e o fluxo zlib/scanlines.
 * Não reencoda pixels nem promete sanitização universal. O chamador deve transportar `bytes`
 * retornados, que são o snapshot validado; o input pode ter mudado durante os awaits.
 * Referências: https://www.w3.org/TR/png-3/ e https://compression.spec.whatwg.org/#supported-formats
 */
export const MAX_IMAGE_BYTES = 64 * 1024;
export const MAX_IMAGE_DIMENSION = 512;
export const MAX_IMAGE_PIXELS = 512 * 512;
const MAX_CHUNKS = 128;
const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10] as const;

export type PngRefusal =
  | 'not-bytes' | 'too-large' | 'signature' | 'truncated' | 'chunk-length' | 'chunk-count'
  | 'chunk-type' | 'crc' | 'chunk-order' | 'unsupported-chunk' | 'chunk-data'
  | 'dimensions' | 'unsupported-format' | 'missing-data' | 'trailing-data'
  | 'capability' | 'deflate' | 'decoded-size' | 'scanline-filter';

export type PngValidation =
  | { ok: true; bytes: Uint8Array; sha256: string; width: number; height: number;
      colorType: 2 | 6; bitDepth: 8; mimeType: 'image/png' }
  | { ok: false; code: PngRefusal };

const refuse = (code: PngRefusal): PngValidation => ({ ok: false, code });

/** CRC-32 do tipo+conteúdo, como definido pelo PNG. Tabela fixa, sem dados externos. */
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[n] = c >>> 0;
}
function crc32(bytes: Uint8Array, start: number, end: number): number {
  let crc = 0xffffffff;
  for (let i = start; i < end; i++) crc = CRC_TABLE[(crc ^ bytes[i]!) & 255]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Lê a descompressão com teto derivado das dimensões já validadas. O input entra em pedaços
 * de 64 bytes, em vez de entregar um arquivo comprimido inteiro ao decoder antes de consumir
 * sua saída. Cada excesso cancela a stream imediatamente; não acumula pixels descomprimidos.
 * O limite cobre dados aceitos/alocados pelo JS; buffers internos do decoder são do navegador.
 */
async function checkScanlines(compressed: Uint8Array<ArrayBuffer>, width: number, height: number, channels: number): Promise<PngRefusal | null> {
  const rowBytes = 1 + width * channels;
  const expected = rowBytes * height;
  let inputOffset = 0;
  let decoded = 0;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    const input = new ReadableStream<BufferSource>({
      pull(controller) {
        if (inputOffset === compressed.byteLength) { controller.close(); return; }
        const end = Math.min(inputOffset + 64, compressed.byteLength);
        controller.enqueue(compressed.subarray(inputOffset, end));
        inputOffset = end;
      },
    });
    reader = input.pipeThrough(new DecompressionStream('deflate')).getReader();
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      const chunk = next.value;
      if (chunk.byteLength > expected - decoded) {
        void reader.cancel().catch(() => {});
        return 'decoded-size';
      }
      // Um scanline começa pelo tipo de filtro; os bytes seguintes podem ser quaisquer amostras.
      const firstFilter = decoded % rowBytes === 0 ? 0 : rowBytes - (decoded % rowBytes);
      for (let i = firstFilter; i < chunk.byteLength; i += rowBytes) {
        if (chunk[i]! > 4) { void reader.cancel().catch(() => {}); return 'scanline-filter'; }
      }
      decoded += chunk.byteLength;
    }
    return decoded === expected ? null : 'decoded-size';
  } catch {
    if (reader) void reader.cancel().catch(() => {});
    return 'deflate';
  } finally {
    reader?.releaseLock();
  }
}

/** Não aceita animação, perfis comprimidos, texto, EXIF ou chunks desconhecidos por conveniência. */
export async function validatePng(input: Uint8Array): Promise<PngValidation> {
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    if (!(input instanceof Uint8Array)) return refuse('not-bytes');
    if (input.byteLength > MAX_IMAGE_BYTES) return refuse('too-large');
    // Copiar antes de qualquer await impede TOCTOU com o buffer do remetente.
    bytes = new Uint8Array(new ArrayBuffer(input.byteLength));
    bytes.set(input);
  } catch { return refuse('not-bytes'); }
  if (bytes.byteLength < SIGNATURE.length || !SIGNATURE.every((b, i) => bytes[i] === b)) return refuse('signature');
  const view = new DataView(bytes.buffer);
  let offset = 8;
  let chunks = 0;
  let width = 0;
  let height = 0;
  let colorType: 2 | 6 = 2;
  let sawHeader = false;
  let sawData = false;
  let sawEnd = false;
  let compressedSize = 0;
  const dataParts: Uint8Array[] = [];
  const metadata = new Set<string>();
  while (offset < bytes.byteLength) {
    if (++chunks > MAX_CHUNKS) return refuse('chunk-count');
    if (bytes.byteLength - offset < 12) return refuse('truncated');
    const length = view.getUint32(offset);
    // Conferir o comprimento antes de calcular views ou percorrer conteúdo.
    if (length > MAX_IMAGE_BYTES || length > bytes.byteLength - offset - 12) return refuse('chunk-length');
    const typeBytes = bytes.subarray(offset + 4, offset + 8);
    if (!typeBytes.every(b => (b >= 65 && b <= 90) || (b >= 97 && b <= 122)) || typeBytes[2]! >= 97) return refuse('chunk-type');
    const type = String.fromCharCode(...typeBytes);
    const start = offset + 8;
    const end = start + length;
    if (crc32(bytes, offset + 4, end) !== view.getUint32(end)) return refuse('crc');
    if (!sawHeader && type !== 'IHDR') return refuse('chunk-order');
    if (type === 'IHDR') {
      if (sawHeader || length !== 13) return refuse('chunk-order');
      width = view.getUint32(start);
      height = view.getUint32(start + 4);
      if (!width || !height || width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION || width * height > MAX_IMAGE_PIXELS) return refuse('dimensions');
      const c = bytes[start + 9];
      if (bytes[start + 8] !== 8 || (c !== 2 && c !== 6) || bytes[start + 10] !== 0 || bytes[start + 11] !== 0 || bytes[start + 12] !== 0) return refuse('unsupported-format');
      colorType = c;
      sawHeader = true;
    } else if (type === 'IDAT') {
      sawData = true;
      compressedSize += length;
      dataParts.push(bytes.subarray(start, end));
    } else if (type === 'IEND') {
      if (!sawData || !compressedSize) return refuse('missing-data');
      if (length !== 0) return refuse('chunk-data');
      if (end + 4 !== bytes.byteLength) return refuse('trailing-data');
      sawEnd = true;
      offset = end + 4;
      break;
    } else if (type === 'sRGB' || type === 'gAMA' || type === 'pHYs') {
      if (sawData || metadata.has(type)) return refuse('chunk-order');
      if (type === 'sRGB' && (length !== 1 || bytes[start]! > 3)) return refuse('chunk-data');
      if (type === 'gAMA' && (length !== 4 || view.getUint32(start) === 0)) return refuse('chunk-data');
      if (type === 'pHYs' && (length !== 9 || bytes[start + 8]! > 1)) return refuse('chunk-data');
      metadata.add(type);
    } else return refuse('unsupported-chunk');
    offset = end + 4;
  }
  if (!sawHeader || !sawData || !sawEnd) return refuse('missing-data');
  if (typeof DecompressionStream !== 'function' || typeof globalThis.crypto?.subtle?.digest !== 'function') return refuse('capability');
  const compressed = new Uint8Array(compressedSize);
  let cursor = 0;
  for (const part of dataParts) { compressed.set(part, cursor); cursor += part.byteLength; }
  const scanlines = await checkScanlines(compressed, width, height, colorType === 2 ? 3 : 4);
  if (scanlines) return refuse(scanlines);
  try {
    const hash = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes));
    const sha256 = Array.from(hash, b => b.toString(16).padStart(2, '0')).join('');
    return { ok: true, bytes, sha256, width, height, colorType, bitDepth: 8, mimeType: 'image/png' };
  } catch { return refuse('capability'); }
}
