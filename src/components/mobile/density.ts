/**
 * Short-viewport density for the bottom sheets.
 *
 * The sheets were authored for a 844px-tall phone and fall apart below it. The
 * measured damage, before this file existed: at 320x568 the harvest sheet showed
 * 3 of its 13 keypad keys, at 375x667 six, and in landscape (844x390) none at
 * all; the material sheet hid 839px of its 1139px form, so a worker who tapped
 * 使用量 saw a big "0 L" and no visible way to type into it.
 *
 * Two thresholds, chosen from the fleet rather than from round numbers:
 *
 *   <= 700px  every phone in portrait except the Pro Max — 320x568, 375x667 and
 *             the 360/390 Androids once the sheet header and the pinned 96px
 *             save button are subtracted. Everything tightens: key height drops
 *             from 72px to 52px, read-outs shrink, section gaps halve.
 *   <= 500px  landscape, and a phone at 200% zoom. Portrait stacking cannot work
 *             here at any density, so the sheet body becomes two columns with
 *             the keypad in its own column beside the read-outs.
 *
 * 52px and 44px keys are below the field app's comfortable 64px but stay above
 * the 44px accessibility floor, and they only apply where the alternative is a
 * key the worker cannot see at all. Nothing here touches the PRIMARY action: the
 * save button stays 96px and stays pinned in the sheet footer at every size.
 *
 * These have to be complete literal class strings — Tailwind scans source text,
 * so a class assembled from fragments at runtime would never be generated.
 */

/**
 * Passed to <Keypad className> — targets the .keypad-key children.
 *
 * The two steps are written as NON-OVERLAPPING ranges rather than as two
 * max-height rules. Tailwind orders `min-h-11` before `min-h-13` inside the same
 * variant group, so a plain `max-height:500px` rule loses to the
 * `max-height:700px` one that also matches, and landscape silently got the
 * 52px keys instead of the 44px ones.
 */
export const KEYPAD_COMPACT =
  "[@media(min-height:501px)_and_(max-height:700px)]:gap-1 " +
  "[@media(min-height:501px)_and_(max-height:700px)]:[&_.keypad-key]:min-h-13 " +
  "[@media(min-height:501px)_and_(max-height:700px)]:[&_.keypad-key]:text-2xl " +
  "[@media(max-height:500px)]:gap-1 " +
  "[@media(max-height:500px)]:[&_.keypad-key]:min-h-11 " +
  "[@media(max-height:500px)]:[&_.keypad-key]:text-xl";

/**
 * The sheet body wrapper: a normal column that becomes two columns in
 * landscape. Children opt into a cell with the SLOT_* classes below; the grid
 * properties are inert while the container is still a flex column.
 */
export const SHEET_BODY =
  "flex flex-col gap-6 [@media(max-height:700px)]:gap-2 " +
  "[@media(max-height:500px)]:grid [@media(max-height:500px)]:grid-cols-2 " +
  "[@media(max-height:500px)]:items-start [@media(max-height:500px)]:gap-x-4";

/**
 * A section caption (等級 / 天気 / 保護具 / 内容). `label-field` is 17px on a
 * 30px line plus an 8px margin; below 700px of viewport height that 38px is
 * worth more to the control under it than to the caption.
 */
export const CAPTION_COMPACT =
  "label-field [@media(max-height:700px)]:mb-1 [@media(max-height:700px)]:text-xs";

/** Read-outs / context — top of the left column in landscape. */
export const SLOT_READOUT = "col-start-1 row-start-1";
/** The keypad — its own full-height column in landscape. */
export const SLOT_KEYPAD = "col-start-2 row-start-1 row-span-2";
/** Everything after the number (grade, weather, PPE) — under the read-outs. */
export const SLOT_REST = "col-start-1 row-start-2";
