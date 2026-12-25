// A man's floor (question C-15, Adam's yes 12:44 PM 12-18): his projection at the minutes he falls to on his worst one night in four. floor = projection x (1 - drop); drop is how far that night's
// minutes sit under his average night's, as a share. Predictable minutes are what it measures: no points swing, no bonus for starting, no weight set by hand. It is worked from the row as it
// stands, so a typed number, a thumb, a role change, his Out and In and a what-if all move it at once. Nothing it gives goes back into a projection, the minutes, the ownership or GPP.
// The drop is his own last nights in tonight's role (low_min, server/minutes/minutes-swing.js lowMinutes) weighed with men of his role and minutes. Pure: the page, the server and the public site run it.
import { isNum, round2 } from "./figures.js?v=3d7fb91ae3d8";

/**
 * How far the worst one night in four falls under the average night, as a share, by role tonight and projected minutes: under 20, 20 to 24, 24 to 28, 28 and over.
 * From the box scores of the 2025-26 and 2026-27 regular seasons to 12-17, 17,760 player nights, blowouts and early exits left out, a small group pulled toward its role's whole. Learned on
 * 2025-26 alone and checked on 5,079 nights of 2026-27: 25% of them fell under it (starters 24%, bench 26%); against our own minutes at lock on six slates, 26% of 421.
 */
export const GROUP_DROP = Object.freeze({
  starter: Object.freeze([0.1189, 0.1351, 0.1148, 0.0725]),
  bench: Object.freeze([0.2237, 0.1705, 0.1429, 0.1535]),
});
const BAND_TOPS = [20, 24, 28];
/** How many nights of the group his own are weighed against: the weight that predicted 2025-26 best of seven tried. */
export const GROUP_NIGHTS = 40;
/** The fewest nights in the role his own figure is read from. */
export const OWN_MIN_NIGHTS = 8;

/** The group's drop for a role and minutes; with no minutes known, the largest of the role's, so a missing figure never makes a man look safer. */
function groupDrop(role, minutes) {
  const drops = GROUP_DROP[role];
  if (!isNum(minutes)) return Math.max(...drops);
  const at = BAND_TOPS.findIndex((top) => minutes < top);
  return drops[at < 0 ? drops.length - 1 : at];
}

/** His own nights in a role as the row carries them: { n, drop }, drop null with too few. low: the row's low_min, { starter?: [nights, drop], bench?: [...] }. */
function ownNights(low, role) {
  const [n = 0, drop = null] = low?.[role] ?? [];
  return { n, drop: n >= OWN_MIN_NIGHTS && isNum(drop) ? drop : null };
}

/** His role as the floor reads it. */
const roleOf = (p) => (p.role_tonight === "starter" ? "starter" : "bench");

/** The share of his projection his floor takes off: { drop, n (his own nights in the role), own (whether they count in it) }. Pure. */
export function dropOf(role, minutes, low = null) {
  const group = groupDrop(role, minutes),
    { n, drop } = ownNights(low, role);
  if (drop === null) return { drop: group, n, own: false };
  return { drop: (n * drop + GROUP_NIGHTS * group) / (n + GROUP_NIGHTS), n, own: true };
}

const nightsWord = (n, role) =>
  `${n} night${n === 1 ? "" : "s"} ${role === "starter" ? "as a starter" : "off the bench"}`;
/** Why the floor is what it is, in one plain sentence. */
function whyOf({ drop, n, own }, role, low) {
  const worst = `His worst 1 night in 4: ${Math.round(drop * 100)}% fewer minutes than his average`;
  if (own) return `${worst} (${nightsWord(n, role)})`;
  const men = `${worst}, from men of his role and minutes`;
  return low
    ? `${men} (he has ${n ? "only " : ""}${nightsWord(n || "no", role)})`
    : `${men} (his own past nights were not found)`;
}

/** A board row's floor and its reason: { floor, why }, both null with no projection, 0 on no minutes. Pure. */
export function floorOf(p) {
  if (!isNum(p?.projection)) return { floor: null, why: null };
  if (p.minutes === 0) return { floor: 0, why: "He has no minutes, so no floor" };
  const role = roleOf(p),
    d = dropOf(role, p.minutes, p.low_min);
  return { floor: round2(p.projection * (1 - d.drop)), why: whyOf(d, role, p.low_min) };
}

/** The row with `floor` and `floor_why` as its figures stand now: the same row when both already say so, else a new one. Pure. */
export function withFloor(p) {
  const { floor, why } = floorOf(p);
  return p.floor === floor && p.floor_why === why ? p : { ...p, floor, floor_why: why };
}

/** Whether his floor rests on men like him alone, his own nights too few or not found. Pure. */
export const floorByGroup = (p) => isNum(p?.floor) && p.minutes !== 0 && !dropOf(roleOf(p), p.minutes, p.low_min).own;

/** Floor points per $1,000 of salary, or null with either missing. Pure. */
export const floorPer1k = (p) => (isNum(p?.floor) && p.salary > 0 ? (p.floor * 1000) / p.salary : null);

/** The two numbers Cash can be built on: the name a setting and a record carry -> the row field. */
export const BUILD_ON = Object.freeze(["projection", "floor"]);
