import { assertBoundedJsonValue, type PayloadLimits } from '@webmaster/contracts';
import { describe, expect, it } from 'vitest';

// Limite inválido (acima do padrão dos contratos) lança 'invalid-limits' até para um valor trivial.
const resolvePayloadLimits = (limits: PayloadLimits) => assertBoundedJsonValue(null, limits);
import { SUBSET_LIMITS } from './atomic-subset';
import { NATIVE_MESSAGE_LIMITS, isWithinNativeLimits } from './protocol';

describe('limites do canal nativo', () => {
  // Regressão real: maxNodes acima do padrão dos contratos fazia TODA mensagem ser recusada.
  it('são aceitos pelos contratos (só apertam os padrões)', () => {
    expect(() => resolvePayloadLimits(NATIVE_MESSAGE_LIMITS)).not.toThrow();
    expect(() => resolvePayloadLimits(SUBSET_LIMITS)).not.toThrow();
  });

  it('aceitam a menor mensagem legítima e recusam payload grande', () => {
    const message = { channel: 'webmaster.poc.native', v: 1, requestId: 'a'.repeat(32), postId: 58, action: { type: 'inspect' } };
    expect(isWithinNativeLimits(message)).toBe(true);
    expect(isWithinNativeLimits({ ...message, pad: 'x'.repeat(NATIVE_MESSAGE_LIMITS.maxBytes) })).toBe(false);
    expect(isWithinNativeLimits({ ...message, list: Array.from({ length: NATIVE_MESSAGE_LIMITS.maxNodes }, () => 0) })).toBe(false);
  });
});
