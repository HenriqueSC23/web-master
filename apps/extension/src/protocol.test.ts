import { describe, expect, it } from 'vitest';
import {
  BRIDGE_CHANNEL,
  RUNTIME_CHANNEL,
  TOGGLE_PANEL_MESSAGE,
  bridgeRequestSchema,
  bridgeResponseSchema,
  runtimeMessageSchema,
} from './protocol';
import { collectObservation } from './diagnose';

const id = 'a'.repeat(32);
const request = { channel: BRIDGE_CHANNEL, v: 1, kind: 'request', id, command: 'diagnose-environment' };
const observation = collectObservation({});
const response = { channel: BRIDGE_CHANNEL, v: 1, kind: 'response', id, ok: true, observation };

describe('bridgeRequestSchema', () => {
  it('aceita somente o comando fechado', () => {
    expect(bridgeRequestSchema.safeParse(request).success).toBe(true);
  });

  it.each([
    ['comando desconhecido', { ...request, command: 'insert' }],
    ['executor genérico', { ...request, command: 'eval', code: '1' }],
    ['campo extra', { ...request, payload: {} }],
    ['versão diferente', { ...request, v: 2 }],
    ['canal diferente', { ...request, channel: 'other' }],
    ['id curto', { ...request, id: 'abc' }],
    ['id com caracteres', { ...request, id: `${'a'.repeat(20)}<>` }],
    ['id longo', { ...request, id: 'a'.repeat(65) }],
    ['não objeto', 'diagnose-environment'],
  ])('recusa %s', (_label, value) => {
    expect(bridgeRequestSchema.safeParse(value).success).toBe(false);
  });
});

describe('bridgeResponseSchema', () => {
  it('aceita observação bem formada e erro fechado', () => {
    expect(bridgeResponseSchema.safeParse(response).success).toBe(true);
    const { observation: _o, ...base } = response;
    expect(bridgeResponseSchema.safeParse({ ...base, ok: false, error: 'internal' }).success).toBe(true);
  });

  it.each([
    ['campo extra na raiz', { ...response, extra: 1 }],
    ['global não listado', { ...response, observation: { ...observation, globals: { ...observation.globals, wp: 'object' } } }],
    ['probe inválido', { ...response, observation: { ...observation, globals: { ...observation.globals, elementor: 'yes' } } }],
    ['versão com HTML', {
      ...response,
      observation: { ...observation, versions: { ...observation.versions, 'ElementorConfig.version': { state: 'present', value: '<b>4</b>' } } },
    }],
    ['versão longa', {
      ...response,
      observation: { ...observation, versions: { ...observation.versions, 'ElementorConfig.version': { state: 'present', value: '1'.repeat(33) } } },
    }],
    ['erro livre', { channel: BRIDGE_CHANNEL, v: 1, kind: 'response', id, ok: false, error: 'stack trace' }],
    ['ok com erro e observação', { ...response, error: 'internal' }],
  ])('recusa %s', (_label, value) => {
    expect(bridgeResponseSchema.safeParse(value).success).toBe(false);
  });
});

describe('runtimeMessageSchema', () => {
  it('aceita somente toggle-panel sem payload', () => {
    expect(runtimeMessageSchema.safeParse(TOGGLE_PANEL_MESSAGE).success).toBe(true);
    expect(runtimeMessageSchema.safeParse({ ...TOGGLE_PANEL_MESSAGE, url: 'https://x' }).success).toBe(false);
    expect(runtimeMessageSchema.safeParse({ channel: RUNTIME_CHANNEL, v: 1, type: 'insert' }).success).toBe(false);
  });
});
