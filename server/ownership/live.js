// Comb% on tonight's board (Adam 3:11 PM 12-05): exactly the plain average of AB% (our model alone, solo-live.js) and TG% (TwoGun's projected ownership as pulled) per man,
// (AB% + TG%) / 2, nothing else: no model on TwoGun's projection, no learned blend weight, no scaling beyond what the average gives (both hold 800%) but one: what TwoGun still has on a man Out
// on our reads goes to the men playing, so Comb% holds 800% too (Adam 3:49 PM 12-21; shareOut). When either side is missing for a
// man his Comb% is blank with the reason on his hover and counted at the foot (G62), never one side alone. A man not playing on our engine or his own mark is 0 (the lead 12-05). Since Adam 2:23 PM 12-02 Comb% is the ownership every reader uses, the
// optimizer's rules and totals included (asMainOwn below); TG% stays beside it. The older Comb% (a model on TwoGun's projection blended with TwoGun's by a graded weight, its own
// optimal-lineup share, spend step and range guard, 12-02 to 12-05) is gone. Pure.
import { SOLO_FEATURES } from "./model-core.js";
import { PAST_FEATURES } from "./features.js";
import { outFor } from "../../figures.js";
import { soloOut } from "./solo-live.js";

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const r2 = (v) => Math.round(v * 100) / 100;
const f1 = (v) => `${v.toFixed(1)}%`;
const men = (n) => `${n} ${n === 1 ? "man" : "men"}`;

/**
 * Global rule (an empty or cold authoritative read is unknown, never zero; the lead 12-02): true when no man playing has a known ownership above 0 (his typed Own % or Comb%), so a
 * build's ownership cap and rules have nothing to read. players: as effectivePlayers gives them. Pure.
 */
export const noOwnershipKnown = (players) =>
  !(players ?? []).some((p) => !outTonight(p) && isNum(p?.proj_own) && p.proj_own > 0);

/** TwoGun's ownership as pulled: tg_own once the row carries Comb% as its ownership (asMainOwn), else the base under a number Adam typed, else the row's own. */
export const tgOwnOf = (p) => (p && "tg_own" in p ? p.tg_own : p?.base ? p.base.proj_own : p?.proj_own);

/**
 * Adam 2:23 PM 12-02 ("let's use AB-Own% and put Twogun next to it"): the row with Comb% as its ownership, so every reader of proj_own (the Comb% column, the optimizer's low-owned
 * rules and ownership sums, the lineups, late swap, the card) reads it: proj_own his typed number, else Comb% (own), else none (Adam 3:11 PM 12-05: never one side alone, so never
 * TwoGun's in its place); base.proj_own the figure under his typed one (Comb% or none); tg_own TwoGun's own, the TG% column. Each mode's part (board/mode-rows.js) alike.
 * Applying it twice gives the same row. Pure.
 */
export function asMainOwn(p, own) {
  const tg = tgOwnOf(p),
    main = isNum(own) ? own : null;
  const part = (r) => ({
    ...r,
    proj_own: r.ovr?.proj_own ?? main,
    ...(r.base ? { base: { ...r.base, proj_own: main } } : {}),
  });
  const out = { ...part(p), tg_own: isNum(tg) ? tg : null };
  if (p.modes && typeof p.modes === "object")
    out.modes = Object.fromEntries(
      Object.entries(p.modes).map(([m, r]) => [m, r && typeof r === "object" ? part(r) : r]),
    );
  return out;
}
/** Out tonight: his own In or Out first, then our engine's not playing or 0 minutes, else 0 minutes on the board. */
export const outTonight = (p) =>
  p?.his === "in" ? false : outFor(p, { engine: true }) || (p?.ours ? p.ours.minutes === 0 : p?.minutes === 0);
/** Whether AB% reads his past (past.js): the board reads the past table only then. */
export const NEEDS_PAST = SOLO_FEATURES.some((f) => PAST_FEATURES.includes(f));

/**
 * The share this build reads, from the saved one (fit-file.js readShare): { state: "fresh" (saved for these figures), "stale" (saved for this board's earlier figures, holding every
 * man of the pool), "failed" (the run for these figures failed, why: the earlier share when it holds every man, else none; code review 12-02), "none" or "problem" (why), byId: Map
 * dk_id -> share or null }. AB%'s share on our projection (solo-live.js soloPool). Pure.
 */
export function pickShare(read, pool) {
  if (read?.problem) return { state: "problem", byId: null, why: read.problem };
  const s = read?.share,
    f = read?.failed;
  if (s && s.key === pool.key) return { state: "fresh", byId: new Map(Object.entries(s.share)) };
  const earlier = s && pool.men.every((m) => m.id in s.share) ? new Map(Object.entries(s.share)) : null;
  if (f && f.key === pool.key) return { state: "failed", byId: earlier, why: f.why, note: f };
  return earlier ? { state: "stale", byId: earlier } : { state: "none", byId: null };
}

/**
 * Comb% for every board man (Adam 3:11 PM 12-05): (AB% + TG%) / 2, to hundredths. solo: applySolo's ({ byId: Map dk_id -> { own, note } }); TG% his tgOwnOf. A man with either side
 * missing is blank, the side named in his note. Returns { state: "ok", byId: Map dk_id -> { own, note }, men, comb, no_ab: [names], no_tg: [names], ab_why } (ab_why: AB%'s blank
 * reason for the whole night, when AB% is blank for every man). The half TwoGun still gives men Out on our reads goes to the men playing (shareOut; Adam 3:49 PM 12-21), so the figures hold
 * 800%: given: { pct, names } or null. A number he typed is laid over these later (asMainOwn) and moves nobody else's. Pure.
 */
export function combOwn(players, solo, abWhy = null) {
  const byId = new Map(),
    noAb = [],
    noTg = [];
  let comb = 0;
  // Adam 1:33 PM 12-16 (question O-8): when TwoGun's board is not up at all (not one man playing has a TwoGun ownership figure) Comb% is our AB% alone, marked as such; with figures for
  // even one man the average rule above stands unchanged. TwoGun's ownership alone is never used.
  const playing = (players ?? []).filter((p) => !soloOut(p));
  const basis = playing.length > 0 && playing.every((p) => !isNum(tgOwnOf(p))) ? "ab" : "avg";
  for (const p of players ?? []) {
    const id = String(p.dk_id),
      ab = solo?.byId?.get(id)?.own,
      tg = tgOwnOf(p);
    // the lead 12-05: a man not playing on our engine or his own mark is 0, never TwoGun's half (AB% is 0 for him too: solo-live.js soloOut)
    if (soloOut(p)) {
      byId.set(id, { own: 0, note: "Out tonight on our own reads: 0%" });
      continue;
    }
    const abMiss = isNum(ab)
      ? null
      : `no AB% for him (${solo?.byId?.get(id)?.note ?? abWhy ?? "AB% is blank tonight"})`;
    if (!isNum(ab)) noAb.push(p.name);
    if (basis === "ab") {
      if (abMiss) {
        byId.set(id, { own: null, note: `Comb% is blank: ${abMiss}` });
        continue;
      }
      byId.set(id, { own: r2(ab), note: `our AB% ${f1(ab)} alone, because TwoGun's ownership is not in yet` });
      comb++;
      continue;
    }
    const miss = [abMiss, isNum(tg) ? null : "no TG% for him (TwoGun gave no ownership)"].filter(Boolean);
    if (!isNum(tg)) noTg.push(p.name);
    if (miss.length) {
      byId.set(id, { own: null, note: `Comb% is blank: ${miss.join(" and ")}` });
      continue;
    }
    byId.set(id, { own: (ab + tg) / 2, note: `the average of AB% ${f1(ab)} and TG% ${f1(tg)}` });
    comb++;
  }
  const given =
    basis === "avg"
      ? shareOut(
          byId,
          (players ?? []).filter((p) => soloOut(p) && tgOwnOf(p) > 0),
        )
      : null;
  for (const o of byId.values()) if (isNum(o.own)) o.own = r2(o.own);
  return {
    state: "ok",
    basis,
    byId,
    men: (players ?? []).length,
    comb,
    no_ab: noAb,
    no_tg: noTg,
    ab_why: abWhy,
    given,
  };
}

/**
 * The half of TwoGun's ownership on the men Out on our reads, handed to the men with a Comb% in proportion to it, nobody past 100% (what he cannot take goes to the rest). byId: combOwn's figures, changed
 * in place with a word on each hover. Returns { pct, names } (what was handed over, from whom), or null with nothing to hand or nobody to take it. Pure but for byId.
 */
function shareOut(byId, outs) {
  const pct = outs.reduce((s, p) => s + tgOwnOf(p) / 2, 0),
    takers = [...byId.values()].filter((o) => o.own > 0).map((o) => ({ o, was: o.own }));
  let left = pct;
  for (let open = takers.filter((t) => t.was < 100); left > 1e-9 && open.length;) {
    const by = 1 + left / open.reduce((s, t) => s + t.o.own, 0);
    left = 0;
    for (const t of open) {
      const to = t.o.own * by;
      t.o.own = Math.min(100, to);
      left += to - t.o.own;
    }
    open = open.filter((t) => t.o.own < 100);
  }
  if (!(pct - left > 0)) return null;
  for (const { o, was } of takers)
    if (o.own - was >= 0.005) o.note += `, plus ${(o.own - was).toFixed(2)}% of what TwoGun has on men who are Out`;
  return { pct: pct - left, names: outs.map((p) => p.name) };
}

/** The words that say Comb% is our AB% alone tonight: the column head's hover and the foot line carry them. */
export const AB_ALONE_WORDS = "TwoGun's ownership is not in yet, so Comb% is our AB% alone";

/**
 * The app's refit in words after a reason, "" with none: refit.js refitOwnership's { running, reason } or { failed, reason }; reason "inputs" when the saved fit was made for other inputs
 * than the code's (G62, the lead 3:08 PM 12-05: each blank Comb% or AB% cell's hover and the foot say so until the new fit lands). Pure.
 */
export function refitWords(refit) {
  const inputs = refit?.reason === "inputs";
  if (refit?.running)
    return inputs
      ? "; refitting for new inputs now, shown when that lands"
      : "; it is being fitted again on new contest results now";
  if (refit?.failed)
    return `; ${inputs ? "refitting for new inputs" : "fitting it again on new contest results"} failed (${refit.failed})`;
  return "";
}

const listed = (names, max = 8) =>
  names.length <= max ? names.join(", ") : `${names.slice(0, max).join(", ")} and ${names.length - max} more`;
/**
 * Comb%'s foot line (G62, G64): what it is and the men it is blank for, by the side missing: { line, warn }. result: combOwn's; refit: the app's refit state (refitWords). Pure.
 */
export function combFoot(result, refit = null) {
  const parts = [];
  if (result.comb === 0 && result.ab_why) parts.push(`blank tonight: ${result.ab_why}`);
  else {
    if (result.no_ab.length)
      parts.push(`${men(result.no_ab.length)} with no AB%, so no Comb% (${listed(result.no_ab)})`);
    if (result.no_tg.length)
      parts.push(`${men(result.no_tg.length)} with no TG%, so no Comb% (${listed(result.no_tg)})`);
  }
  const after = refitWords(refit),
    said = after && parts.some((t) => t.includes(after.slice(2))); // AB%'s reason may already carry the refit's words
  const given = result.given
    ? `, with the ${f1(result.given.pct)} TwoGun's half still has on ${men(result.given.names.length)} Out on our reads (${listed(result.given.names)}) handed to the men playing`
    : "";
  const what = result.basis === "ab" ? AB_ALONE_WORDS : `the plain average of AB% and TG% per man${given}`;
  return {
    line: `Comb%: ${what}${parts.map((t) => `; ${t}`).join("")}${said ? "" : after}`,
    warn: parts.length > 0 || Boolean(refit?.failed),
  };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-11-23" -> "Nov 23". Pure. */
export const dayWords = (ymd) => {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(ymd ?? "");
  return m ? `${MONTHS[Number(m[1]) - 1]} ${Number(m[2])}` : String(ymd);
};
