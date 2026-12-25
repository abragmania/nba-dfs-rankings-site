// Entries tab 2, "Fill spots from saved lineups": every spot still on his uploaded lineup, or on none, takes a saved lineup in one click, in
// place of one menu per spot. Pure: the plan and its words; the page sends each spot as its own menu would (lsw-upload-flow.js fillSpots).
import { gppNumber } from "./assign-order.js?v=8ec93d6e29cf";
import { isCashSpot } from "./spot-name.js?v=8ec93d6e29cf";
import { isNum } from "./figures.js?v=8ec93d6e29cf";

/** The same eight men are one lineup, whatever their slots. "" for a spot with none. */
const keyOf = (ids) => (ids.every((id) => id == null) ? "" : [...ids].sort().join("|"));

/**
 * spots: the screen's spots, { name, mode, lineup (8 ids or nulls), free }; free: it holds his uploaded DraftKings lineup or nothing. A spot
 * that is not free holds a lineup he set or swapped, and is never written. saved: the slate's saved lineups; pool(mode): Map dk_id -> the man
 * as that mode shows him.
 * Free GPP #n spots, in number order, take the GPP lineups no left spot holds, highest projection first (the Lineups tab's own default
 * order), a lineup holding a man with no projection after them all (noTotal counts them). The free Cash spot takes the Cash lineup only when exactly one is saved: between several the choice is Adam's. A lineup holding a
 * man who is off the slate takes no spot; one holding an Out man is his choice and takes its spot like any other (Adam 2:59 PM 12-24).
 * Returns { assignments: [{ spot, lineup_id }], asSet (left as he set them), out, spare (GPP lineups past the last free spot), empty (free
 * spots left as they were), twice (unfilled spots whose lineup is also on another spot), holdsOut (unfilled spots holding a man off the slate),
 * cashChoice (how many Cash lineups, when there is more than one for the Cash spot) }.
 */
export function planFill({ spots, saved, pool }) {
  const playing = (mode, id) => {
    const p = pool(mode).get(id);
    return Boolean(p && !p.missing);
  };
  // a lineup's total, or null when any man's projection is unknown (R1: unknown is never 0); such a lineup is ranked after every lineup with a total, and counted (noTotal)
  const proj = (l) => {
    const ps = l.slots.map((id) => pool(l.mode).get(id)?.proj);
    return ps.every(isNum) ? ps.reduce((t, v) => t + v, 0) : null;
  };
  const ok = saved.filter((l) => l.legal !== false && l.slots.every((id) => playing(l.mode, id)));
  const free = spots.filter((s) => s.free);
  const kept = new Set(spots.filter((s) => !s.free).map((s) => keyOf(s.lineup)));
  const gppSpots = free.filter((s) => gppNumber(s.name) !== null).sort((a, b) => gppNumber(a.name) - gppNumber(b.name));
  const totals = new Map(ok.map((l) => [l, proj(l)]));
  const gpp = ok
    .filter((l) => l.mode !== "Cash" && !kept.has(keyOf(l.slots)))
    .sort((a, b) => {
      const x = totals.get(a),
        y = totals.get(b);
      if (x === null || y === null) return (x === null) - (y === null);
      return y - x;
    });
  const assignments = gppSpots.slice(0, gpp.length).map((s, i) => ({ spot: s.name, lineup_id: String(gpp[i].id) }));
  const cashSpot = free.find((s) => isCashSpot(s.name));
  const cash = ok.filter((l) => l.mode === "Cash");
  if (cashSpot && cash.length === 1 && !kept.has(keyOf(cash[0].slots)))
    assignments.unshift({ spot: cashSpot.name, lineup_id: String(cash[0].id) });
  const given = new Map(assignments.map((a) => [a.spot, keyOf(ok.find((l) => String(l.id) === a.lineup_id).slots)]));
  const after = spots.map((s) => ({ ...s, key: given.get(s.name) ?? keyOf(s.lineup) }));
  const unfilled = after.filter((s) => !given.has(s.name) && s.key !== "");
  return {
    assignments,
    asSet: spots.filter((s) => !s.free).map((s) => s.name),
    out: saved.length - ok.length,
    spare: Math.max(0, gpp.length - gppSpots.length),
    empty: free.filter((s) => !given.has(s.name)).map((s) => s.name),
    twice: unfilled.filter((s) => after.some((o) => o.name !== s.name && o.key === s.key)).map((s) => s.name),
    holdsOut: unfilled.filter((s) => !s.lineup.every((id) => playing(s.mode, id))).map((s) => s.name),
    cashChoice: cashSpot && cash.length > 1 ? cash.length : 0,
    noTotal: gpp.filter((l) => totals.get(l) === null).length,
  };
}

/** What was done and what was not, in one message. */
export function fillWords(plan) {
  const n = plan.assignments.length;
  const parts = [
    n
      ? `${n} ${n === 1 ? "spot" : "spots"} filled from your saved lineups, highest projection first`
      : "No spot was filled",
  ];
  if (plan.asSet.length) parts.push(`left as you set: ${plan.asSet.join(", ")}`);
  if (plan.empty.length) parts.push(`not filled: ${plan.empty.join(", ")}`);
  if (plan.twice.length) parts.push(`holding the same lineup as another spot: ${plan.twice.join(", ")}`);
  if (plan.holdsOut.length) parts.push(`holding a man off the slate: ${plan.holdsOut.join(", ")}`);
  if (plan.cashChoice) parts.push(`${plan.cashChoice} Cash lineups are saved, so pick the Cash one in its list`);
  if (plan.spare) parts.push(`${plan.spare} saved GPP ${plan.spare === 1 ? "lineup" : "lineups"} had no spot left`);
  if (plan.out) parts.push(`${plan.out} skipped for holding a man off the slate`);
  if (plan.noTotal)
    parts.push(
      `${plan.noTotal} saved GPP ${plan.noTotal === 1 ? "lineup was" : "lineups were"} ranked last for holding a man with no projection`,
    );
  return `${parts.join("; ")}.`;
}
