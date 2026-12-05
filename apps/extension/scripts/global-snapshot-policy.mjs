// Pure, closed policy for keyed snapshot diffs of the read-only globals panel proof. No I/O.
// Input: the list produced by diffSnapshots() in global-tokens-panel.mjs.
//  - [] → 'unchanged'
//  - only {site:'a'|'b', option:<one of the 4 observed housekeeping options>} → 'review' (explicit)
//  - anything else (other option, similar name, extra field, post/meta/kit/global, malformed) → 'fail'
// A 'review' result is never reported as "unchanged".

/** Exactly the options observed changing on editor load in the 2026-12-05 runs. */
export const REVIEW_OPTIONS = Object.freeze([
  '_elementor_free_to_pro_upsell',
  '_elementor_notifications_data',
  '_elementor_v4_promotions',
  'elementor_pro_setup_panel_promotion_assets_data',
]);

const isKnownOption = change =>
  change !== null && typeof change === 'object' && !Array.isArray(change)
  && Object.keys(change).length === 2 && Object.hasOwn(change, 'site') && Object.hasOwn(change, 'option')
  && (change.site === 'a' || change.site === 'b')
  && typeof change.option === 'string' && REVIEW_OPTIONS.includes(change.option);

export function classifySnapshotChanges(changes) {
  if (!Array.isArray(changes)) return { verdict: 'fail', review: [], unknown: ['malformed'] };
  const review = [], unknown = [];
  for (const change of changes) {
    if (isKnownOption(change)) review.push(`${change.site}:${change.option}`);
    else unknown.push(change);
  }
  if (unknown.length) return { verdict: 'fail', review, unknown };
  return { verdict: review.length ? 'review' : 'unchanged', review, unknown };
}
