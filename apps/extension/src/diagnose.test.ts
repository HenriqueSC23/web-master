import { describe, expect, it, vi } from 'vitest';
import { collectObservation, observeVersion, probe } from './diagnose';
import { observationSchema } from './protocol';

describe('collectObservation', () => {
  it('reporta tudo ausente em página sem editor', () => {
    const obs = collectObservation({});
    expect(Object.values(obs.globals).every(v => v === 'absent')).toBe(true);
    expect(Object.values(obs.versions).every(v => v.state === 'absent')).toBe(true);
    expect(observationSchema.safeParse(obs).success).toBe(true);
  });

  it('observa tipos sem chamar funções da página', () => {
    const run = vi.fn();
    const page = {
      elementor: { config: { version: '3.99.0-beta1' } },
      elementorCommon: { storage: {} },
      $e: { run },
      ElementorConfig: { version: 42 },
    };
    const obs = collectObservation(page);
    expect(obs.globals).toMatchObject({ elementor: 'object', $e: 'object', elementorPro: 'absent' });
    expect(obs.members).toEqual({ '$e.run': 'function', 'elementorCommon.storage': 'object' });
    expect(obs.versions['elementor.config.version']).toEqual({ state: 'present', value: '3.99.0-beta1' });
    expect(obs.versions['ElementorConfig.version']).toEqual({ state: 'invalid' });
    expect(run).not.toHaveBeenCalled();
    expect(observationSchema.safeParse(obs).success).toBe(true);
  });

  it('getter que lança vira unreadable/invalid, sem propagar', () => {
    const page = Object.defineProperty({}, 'elementor', { get() { throw new Error('hostil'); } });
    expect(probe(page, 'elementor')).toBe('unreadable');
    expect(observeVersion(page, 'elementor.config.version')).toEqual({ state: 'invalid' });
  });

  it('versão com marcação ou longa não é aceita', () => {
    expect(observeVersion({ ElementorConfig: { version: '<img src=x>' } }, 'ElementorConfig.version')).toEqual({ state: 'invalid' });
    expect(observeVersion({ ElementorConfig: { version: '1'.repeat(33) } }, 'ElementorConfig.version')).toEqual({ state: 'invalid' });
  });
});
