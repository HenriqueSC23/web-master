import { describe, expect, it } from 'vitest';
import { environmentSchema, parsePocComponent } from './index';

function fixture() {
  return {
    schemaVersion: 1, id: 'hero-test', name: 'Hero',
    source: { kind: 'synthetic', label: 'Synthetic contract test' },
    implementation: {
      technology: 'elementor', family: 'atomic',
      document: { title: 'Hero', type: 'page', version: '0.4', page_settings: [], content: [{ id: 'test', elType: 'e-flexbox', elements: [] }] },
    },
    requirements: { provider: 'free', features: [] },
    evidence: { status: 'unverified', notes: [] },
  };
}

describe('PoC package shape', () => {
  it('preserves unverified evidence instead of claiming lab validation', () => {
    expect(parsePocComponent(fixture()).evidence.status).toBe('unverified');
  });
  it('rejects unknown schema versions', () => {
    expect(() => parsePocComponent({ ...fixture(), schemaVersion: 2 })).toThrow();
  });
  it.each(['../secret.png', '/asset.png', 'https://example.test/a.png', 'assets/../../a.png'])('rejects unsafe asset path %s', path => {
    expect(() => parsePocComponent({ ...fixture(), assets: [{ id: 'image', path, sha256: 'a'.repeat(64), mimeType: 'image/png' }] })).toThrow();
  });
  it('keeps PRO Elements distinct from official Pro', () => {
    expect(environmentSchema.parse({ provider: 'pro-elements', atomic: true }).provider).toBe('pro-elements');
    expect(environmentSchema.safeParse({ provider: 'pro', atomic: true }).success).toBe(false);
  });
});
