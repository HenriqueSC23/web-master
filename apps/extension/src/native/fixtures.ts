import f01 from './fixtures/f01.json';
import type { FixtureId } from './protocol';

/**
 * Fixtures empacotadas na extensão (sem download). Cada uma veio de criação nativa + save +
 * readback em página própria do laboratório; proveniência e hash em `fixtures/<id>.meta.json`.
 * O service worker ainda passa cada uma pelo sanitizador antes de usar.
 */
export const NATIVE_FIXTURES: Readonly<Record<FixtureId, unknown>> = Object.freeze({ f01 });

export const FIXTURE_LABELS: Readonly<Record<FixtureId, string>> = Object.freeze({
  f01: 'F01 sintética: contêiner Flexbox com título, parágrafo e botão; estilos locais; sem imagem',
});
