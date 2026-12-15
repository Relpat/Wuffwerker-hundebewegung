/** Former stride preview of stage A1/A2. Since 15.12.2026 the large,
 * measured strides are the gait defaults (gaits.js), so the preview adds
 * nothing any more. Kept as empty overrides for callers and tests that still
 * loop over it. */
export const PREVIEW_GAITS = Object.freeze({
  walk: Object.freeze({}), trot: Object.freeze({}), pace: Object.freeze({}), run: Object.freeze({}),
});
