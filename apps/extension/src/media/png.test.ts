import { describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { deflateSync, deflateRawSync, gzipSync } from 'node:zlib';
import { MAX_IMAGE_BYTES, MAX_IMAGE_DIMENSION, MAX_IMAGE_PIXELS, validatePng } from './png';

const signature = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);
function concat(...parts: Uint8Array[]): Uint8Array {
  const result = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0));
  let offset = 0;
  for (const p of parts) { result.set(p, offset); offset += p.byteLength; }
  return result;
}
function u32(n: number): Uint8Array {
  const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n); return b;
}
/** Fixture builder usa CRC bit a bit, independente da tabela do produto. */
function chunk(type: string, data: Uint8Array = new Uint8Array()): Uint8Array {
  const body = concat(new TextEncoder().encode(type), data);
  let c = 0xffffffff;
  for (const b of body) {
    c ^= b;
    for (let i = 0; i < 8; i++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return concat(u32(data.byteLength), body, u32((c ^ 0xffffffff) >>> 0));
}
function header(width = 2, height = 2, colorType = 6, overrides: Partial<{ bitDepth: number; compression: number; filter: number; interlace: number }> = {}): Uint8Array {
  return chunk('IHDR', concat(u32(width), u32(height), Uint8Array.from([
    overrides.bitDepth ?? 8, colorType, overrides.compression ?? 0, overrides.filter ?? 0, overrides.interlace ?? 0,
  ])));
}
function scanlines(width = 2, height = 2, channels = 4): Uint8Array {
  const stride = 1 + width * channels; const raw = new Uint8Array(height * stride);
  for (let i = 0; i < raw.byteLength; i++) raw[i] = i % stride ? (i * 37) & 255 : 0;
  return raw;
}
function image(options: { width?: number; height?: number; colorType?: number; raw?: Uint8Array; compressed?: Uint8Array; before?: Uint8Array[]; splitAt?: number } = {}): Uint8Array {
  const width = options.width ?? 2; const height = options.height ?? 2; const colorType = options.colorType ?? 6;
  const data = options.compressed ?? deflateSync(options.raw ?? scanlines(width, height, colorType === 2 ? 3 : 4));
  const chunks = options.splitAt === undefined ? [chunk('IDAT', data)] : [chunk('IDAT', data.subarray(0, options.splitAt)), chunk('IDAT'), chunk('IDAT', data.subarray(options.splitAt))];
  return concat(signature, header(width, height, colorType), ...(options.before ?? []), ...chunks, chunk('IEND'));
}

describe('validatePng: bytes limitados, estrutura e dados reais', () => {
  it.each([2, 6])('aceita RGB/RGBA8 não entrelaçado (colorType %i) e confere o hash dos bytes devolvidos', async colorType => {
    const input = image({ colorType }); const result = await validatePng(input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result).toMatchObject({ width: 2, height: 2, colorType, bitDepth: 8, mimeType: 'image/png' });
    expect(result.sha256).toBe(createHash('sha256').update(input).digest('hex'));
    expect(result.bytes).toEqual(input); expect(result.bytes).not.toBe(input);
  });

  it('aceita múltiplos IDAT consecutivos e comprimentos zero sem alterar os bytes', async () => {
    const input = image({ splitAt: 3 }); const result = await validatePng(input);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.bytes).toEqual(input);
  });

  it('valida um snapshot antes do primeiro await, não o buffer mutável fornecido', async () => {
    const input = image(); const original = input.slice(); const pending = validatePng(input);
    input.fill(0);
    const result = await pending;
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.bytes).toEqual(original);
  });

  it('aceita uma view parcial sem incluir bytes alheios do buffer', async () => {
    const png = image(); const buffer = concat(Uint8Array.of(1, 2, 3), png, Uint8Array.of(4, 5));
    const result = await validatePng(buffer.subarray(3, 3 + png.byteLength));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.bytes).toEqual(png);
  });

  it.each([null, undefined, 'image/png', new ArrayBuffer(8), { byteLength: 8 }, Object.create(Uint8Array.prototype)])('recusa entrada que não é Uint8Array válida', async input => {
    expect(await validatePng(input as Uint8Array)).toEqual({ ok: false, code: 'not-bytes' });
  });

  it('recusa buffer detached sem lançar', async () => {
    const input = image(); structuredClone(input.buffer, { transfer: [input.buffer] });
    expect((await validatePng(input)).ok).toBe(false);
  });

  it('confere o tamanho antes de copiar ou descomprimir', async () => {
    expect(await validatePng(new Uint8Array(MAX_IMAGE_BYTES + 1))).toEqual({ ok: false, code: 'too-large' });
  });

  it.each([new Uint8Array(), new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'), Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]), signature.subarray(0, 7)])('recusa assinatura ausente/HTML/SVG/JPEG', async bytes => {
    expect(await validatePng(bytes)).toEqual({ ok: false, code: 'signature' });
  });

  it('recusa CRC de chunk alterado, inclusive quando a assinatura é correta', async () => {
    const input = image(); input[16] = input[16]! ^ 1;
    expect(await validatePng(input)).toEqual({ ok: false, code: 'crc' });
  });

  it.each([1, 5, 11])('recusa header de chunk incompleto (%i bytes)', async n => {
    expect(await validatePng(concat(signature, new Uint8Array(n)))).toEqual({ ok: false, code: 'truncated' });
  });

  it('recusa comprimento impossível antes de criar a view', async () => {
    const input = image(); new DataView(input.buffer).setUint32(8, 0x7fffffff);
    expect(await validatePng(input)).toEqual({ ok: false, code: 'chunk-length' });
  });

  it.each([[0, 1], [1, 0], [MAX_IMAGE_DIMENSION + 1, 1], [1, MAX_IMAGE_DIMENSION + 1], [0xffffffff, 1]])('recusa dimensões não aceitas %i×%i', async (width, height) => {
    const input = concat(signature, header(width, height), chunk('IDAT', deflateSync(Uint8Array.of(0))), chunk('IEND'));
    expect(await validatePng(input)).toEqual({ ok: false, code: 'dimensions' });
  });

  it('aceita o limite máximo de pixels quando a expansão cabe exatamente', async () => {
    expect(MAX_IMAGE_PIXELS).toBe(MAX_IMAGE_DIMENSION * MAX_IMAGE_DIMENSION);
    const raw = new Uint8Array((MAX_IMAGE_DIMENSION * 4 + 1) * MAX_IMAGE_DIMENSION);
    const result = await validatePng(image({ width: MAX_IMAGE_DIMENSION, height: MAX_IMAGE_DIMENSION, raw }));
    expect(result.ok).toBe(true);
  });

  it.each([{ bitDepth: 16 }, { compression: 1 }, { filter: 1 }, { interlace: 1 }])('recusa formato não suportado %j', async overrides => {
    const input = concat(signature, header(2, 2, 6, overrides), chunk('IDAT', deflateSync(scanlines())), chunk('IEND'));
    expect(await validatePng(input)).toEqual({ ok: false, code: 'unsupported-format' });
  });
  it.each([0, 3, 4])('recusa cor fora do recorte RGB/RGBA: %i', async colorType => {
    const input = concat(signature, header(2, 2, colorType), chunk('IDAT', deflateSync(scanlines())), chunk('IEND'));
    expect(await validatePng(input)).toEqual({ ok: false, code: 'unsupported-format' });
  });

  it('exige IHDR primeiro e único', async () => {
    expect(await validatePng(concat(signature, chunk('IDAT', deflateSync(scanlines())), header(), chunk('IEND')))).toEqual({ ok: false, code: 'chunk-order' });
    expect(await validatePng(concat(signature, header(), header(), chunk('IDAT', deflateSync(scanlines())), chunk('IEND')))).toEqual({ ok: false, code: 'chunk-order' });
  });

  it.each(['acTL', 'fcTL', 'fdAT', 'iCCP', 'eXIf', 'tEXt', 'iTXt', 'zTXt', 'PLTE', 'ABCD'])('recusa chunk fora da lista fechada %s', async name => {
    expect(await validatePng(image({ before: [chunk(name, Uint8Array.of(1))] }))).toEqual({ ok: false, code: 'unsupported-chunk' });
  });
  it('recusa o bit reservado e tipos que não são letras', async () => {
    expect(await validatePng(image({ before: [chunk('abca')] }))).toEqual({ ok: false, code: 'chunk-type' });
    expect(await validatePng(image({ before: [chunk('a!CD')] }))).toEqual({ ok: false, code: 'chunk-type' });
  });

  it('aceita somente metadados benignos limitados antes de IDAT', async () => {
    const result = await validatePng(image({ before: [chunk('sRGB', Uint8Array.of(0)), chunk('gAMA', u32(45455)), chunk('pHYs', concat(u32(3780), u32(3780), Uint8Array.of(1)))] }));
    expect(result.ok).toBe(true);
  });
  it.each([chunk('sRGB', Uint8Array.of(4)), chunk('gAMA', u32(0)), chunk('pHYs', new Uint8Array(8)), chunk('pHYs', concat(u32(1), u32(1), Uint8Array.of(2)))])('recusa metadado malformado', async metadata => {
    expect(await validatePng(image({ before: [metadata] }))).toEqual({ ok: false, code: 'chunk-data' });
  });
  it('recusa metadado duplicado ou entre IDAT', async () => {
    expect(await validatePng(image({ before: [chunk('sRGB', Uint8Array.of(0)), chunk('sRGB', Uint8Array.of(0))] }))).toEqual({ ok: false, code: 'chunk-order' });
    const data = deflateSync(scanlines());
    const input = concat(signature, header(), chunk('IDAT', data.subarray(0, 2)), chunk('pHYs', new Uint8Array(9)), chunk('IDAT', data.subarray(2)), chunk('IEND'));
    expect(await validatePng(input)).toEqual({ ok: false, code: 'chunk-order' });
  });

  it('limita quantidade de chunks, mesmo vazios', async () => {
    const input = concat(signature, header(), ...Array.from({ length: 129 }, () => chunk('IDAT')), chunk('IEND'));
    expect(await validatePng(input)).toEqual({ ok: false, code: 'chunk-count' });
  });
  it('exige dados e IEND vazio, sem bytes após o fim', async () => {
    expect(await validatePng(concat(signature, header(), chunk('IEND')))).toEqual({ ok: false, code: 'missing-data' });
    expect(await validatePng(image().subarray(0, -12))).toEqual({ ok: false, code: 'missing-data' });
    expect(await validatePng(concat(image(), Uint8Array.of(0)))).toEqual({ ok: false, code: 'trailing-data' });
    const input = concat(signature, header(), chunk('IDAT', deflateSync(scanlines())), chunk('IEND', Uint8Array.of(0)));
    expect(await validatePng(input)).toEqual({ ok: false, code: 'chunk-data' });
  });

  it.each([Uint8Array.of(1, 2, 3), deflateRawSync(scanlines()), gzipSync(scanlines()), concat(deflateSync(scanlines()), Uint8Array.of(1)), concat(deflateSync(scanlines()), deflateSync(scanlines()))])('recusa zlib inválido, outro formato e dados comprimidos adicionais', async compressed => {
    expect(await validatePng(image({ compressed }))).toEqual({ ok: false, code: 'deflate' });
  });
  it('confere checksum zlib além do CRC do chunk', async () => {
    const data = deflateSync(scanlines()); data[data.length - 1] = data[data.length - 1]! ^ 1;
    expect(await validatePng(image({ compressed: data }))).toEqual({ ok: false, code: 'deflate' });
  });
  it.each([-1, 1])('exige tamanho exato de scanlines (delta %i)', async delta => {
    const raw = scanlines(); const wrong = delta < 0 ? raw.subarray(0, raw.length - 1) : concat(raw, Uint8Array.of(0));
    expect(await validatePng(image({ raw: wrong }))).toEqual({ ok: false, code: 'decoded-size' });
  });
  it('interrompe expansão que excede o tamanho declarado no IHDR', async () => {
    const compressed = deflateSync(new Uint8Array(8 * 1024 * 1024));
    expect(compressed.byteLength).toBeLessThan(MAX_IMAGE_BYTES);
    expect(await validatePng(image({ width: 1, height: 1, compressed }))).toEqual({ ok: false, code: 'decoded-size' });
  });
  it.each([0, 1, 2, 3, 4])('aceita filtro de scanline %i', async filter => {
    const raw = scanlines(); raw[0] = filter; raw[9] = filter;
    expect((await validatePng(image({ raw }))).ok).toBe(true);
  });
  it('confere filtros também quando o scanline cruza chunks de saída do decoder', async () => {
    const width = 97; const height = 300; const raw = scanlines(width, height); raw[(1 + width * 4) * 240] = 5;
    expect(await validatePng(image({ width, height, raw }))).toEqual({ ok: false, code: 'scanline-filter' });
  });
  it('recusa filtro de scanline fora de0–4', async () => {
    const raw = scanlines(); raw[9] = 255;
    expect(await validatePng(image({ raw }))).toEqual({ ok: false, code: 'scanline-filter' });
  });
  it('recusa se a plataforma não oferece o decoder necessário', async () => {
    vi.stubGlobal('DecompressionStream', undefined);
    try { expect(await validatePng(image())).toEqual({ ok: false, code: 'capability' }); }
    finally { vi.unstubAllGlobals(); }
  });
});
