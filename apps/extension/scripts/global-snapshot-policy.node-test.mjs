// node --test scripts/global-snapshot-policy.node-test.mjs  (node:test; not part of the vitest include)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { REVIEW_OPTIONS, classifySnapshotChanges } from './global-snapshot-policy.mjs';

test('empty diff is unchanged, nothing to review', () => {
  assert.deepEqual(classifySnapshotChanges([]), { verdict: 'unchanged', review: [], unknown: [] });
});

test('the four exact observed options on either site are an explicit REVIEW, not unchanged', () => {
  const changes = REVIEW_OPTIONS.flatMap(option => [{ site: 'a', option }, { site: 'b', option }]);
  const result = classifySnapshotChanges(changes);
  assert.equal(result.verdict, 'review');
  assert.equal(result.review.length, 8);
  assert.deepEqual(result.unknown, []);
  assert.deepEqual(REVIEW_OPTIONS, ['_elementor_free_to_pro_upsell', '_elementor_notifications_data', '_elementor_v4_promotions', 'elementor_pro_setup_panel_promotion_assets_data']);
});

test('similar or previously tolerated option names fail', () => {
  for (const option of ['_elementor_assets_data', 'elementor_atomic_cache_validity__global', 'elementor_side_menu_assets_data',
    '_elementor_v4_promotions ', '_ELEMENTOR_V4_PROMOTIONS', '_elementor_v4_promotions2', 'x_elementor_notifications_data', 'elementor_active_kit']) {
    assert.equal(classifySnapshotChanges([{ site: 'b', option }]).verdict, 'fail', option);
  }
});

test('extra field, unknown site or malformed entries fail', () => {
  for (const change of [
    { site: 'b', option: '_elementor_v4_promotions', meta: '_elementor_data' },
    { site: 'c', option: '_elementor_v4_promotions' },
    { option: '_elementor_v4_promotions' },
    { site: 'b', option: ['_elementor_v4_promotions'] },
    null, 'b:_elementor_v4_promotions', [],
  ]) assert.equal(classifySnapshotChanges([change]).verdict, 'fail', JSON.stringify(change));
  assert.equal(classifySnapshotChanges(undefined).verdict, 'fail');
  assert.equal(classifySnapshotChanges({}).verdict, 'fail');
});

test('post, meta, kit and global-resource changes fail even next to known options', () => {
  const known = { site: 'a', option: '_elementor_v4_promotions' };
  for (const change of [
    { site: 'a', post: '66', key: 'contentSha' },
    { site: 'b', post: '135', meta: '_elementor_data' },
    { site: 'b', post: '1630', meta: '_elementor_global_classes' },
    { site: 'a', key: 'kit' },
    { site: 'b', post: '999', key: 'post-added' },
  ]) {
    const result = classifySnapshotChanges([known, change]);
    assert.equal(result.verdict, 'fail', JSON.stringify(change));
    assert.deepEqual(result.review, ['a:_elementor_v4_promotions']);
    assert.equal(result.unknown.length, 1);
  }
});
