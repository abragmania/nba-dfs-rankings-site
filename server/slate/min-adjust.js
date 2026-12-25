// The slate's one conversion of his typed minutes into adjustments (Adam 6:23 PM 12-23, confirmed 6:29 PM): until then a minutes number he typed replaced the model's figure (scenarios.json
// pins.m); from then on his one minutes control is an adjustment on the model's figure (pins.a). On the first read after the switch each typed number becomes his number less the model's figure at
// that moment, so nothing on screen moves, and from then on his minutes follow the model. Each number converts once (it is typed no longer after), recorded in the file (`adjust`); one the model
// cannot carry on that read waits, still typed, for a read that can.
// His saved work, so: the file as it stood is copied whole into the slate folder before the one write; a team is converted only when every man's minutes on every one of its scenarios come out the
// same after as before (to the thousandth), else the team is left exactly as it was; a number that cannot be converted (the man Out in that scenario, or no model figure for him) stays a typed
// number, still read as typed, and is named in the record and the log (G62). Nothing is dropped.
import fs from "../../site/shim/fs.js?v=1020fa0b5ad9";
import path from "../../site/shim/path.js?v=1020fa0b5ad9";
import { info, warn } from "../../site/shim/log.js?v=1020fa0b5ad9";
import { writeFileAtomic } from "../../site/shim/atomic.js?v=1020fa0b5ad9";
import { isNum } from "../../figures.js?v=1020fa0b5ad9";
import { outsOf, scenario, teamFor, ADJUST_CAP as adjustCap } from "../../console-engine.js?v=1020fa0b5ad9";
import { oursUse } from "../../console-ours.js?v=1020fa0b5ad9";
import { callTimes, flipWins } from "../../console-tier.js?v=1020fa0b5ad9";
import { liveFlips } from "../../console-roles.js?v=1020fa0b5ad9";
import { badTypedStamp } from "../../typed-stamp.js?v=1020fa0b5ad9";
import { readScenarios, writeScenarios, scenariosFile } from "./scenarios.js?v=1020fa0b5ad9";

const SAME = 0.001; // minutes: stored to thousandths, so a figure this close is the same figure

/** One scenario's minutes for every man: Map id -> min (null when none). Pure. */
const minutesOn = (team, outs, pins) => new Map(scenario(team, outs, pins).rows.map((r) => [r.id, r.min]));

/** Whether two scenarios' minutes are the same for every man (both missing, or within SAME). Pure. */
function sameMinutes(a, b) {
  if (a.size !== b.size) return false;
  for (const [id, x] of a) {
    const y = b.get(id);
    if (isNum(x) !== isNum(y) || (isNum(x) && Math.abs(x - y) > SAME)) return false;
  }
  return true;
}

/**
 * Every typed minutes number in the file turned into an adjustment on the model's figure now. file: readScenarios' answer; inputs: the Console's inputs (console-inputs.js buildInputs) the figures are worked
 * on. Returns { teams (the file's teams, converted where they could be), converted: [{ team, key, id, typed, model, adj }], kept: [{ team, key, id, typed, why }] }. Pure: nothing is written.
 */
export function convertTypedPins(file, inputs, { engineOnly = true } = {}) {
  const teams = structuredClone(file?.teams ?? {}),
    converted = [],
    kept = [],
    setAside = [];
  for (const [code, rec] of Object.entries(teams)) {
    const keys = Object.entries(rec?.pins ?? {}).filter(([, p]) => Object.keys(p?.m ?? {}).length);
    if (!keys.length) continue;
    const t = inputs?.teams?.[code];
    const why = !t
      ? "his team is not on the slate's Console inputs"
      : engineOnly && (t.minutes_failed || !oursUse(teamFor(t, rec)).ok)
        ? "the minutes engine has no figures for his team on this read, so the model's figure is not known; it is turned on a later read"
        : null; // a figure made on TwoGun's fallback would make his minutes jump once the engine is back
    if (why) {
      for (const [key, p] of keys)
        for (const [id, v] of Object.entries(p.m)) kept.push({ team: code, key, id, typed: v, why });
      continue;
    }
    const team = teamFor(t, rec),
      known = new Set(t.men.map((p) => p.id)),
      next = structuredClone(rec),
      mine = [],
      held = [],
      gone = [],
      shown = {}; // each scenario's pins as the board showed them before the switch: the numbers the 11-20 rule had set aside not in use
    for (const [key, p] of keys) {
      const outs = outsOf(key).filter((id) => known.has(id));
      const aside = setAsideNow({ ...team, scenario_key: key }, outs, p, known);
      shown[key] = structuredClone(p);
      for (const id of aside.keys()) delete shown[key].m[id];
      for (const [id, typed] of Object.entries(p.m)) {
        if (aside.has(id)) {
          // the board already showed the model's figure for him: he follows the model from now on, with no adjustment (the review of 12-23, finding 1)
          const np = next.pins[key];
          delete np.m[id];
          if (!Object.keys(np.m).length) delete np.m;
          if (next.stamps?.m?.[key]) delete next.stamps.m[key][id];
          gone.push({ team: code, key, id, typed, why: aside.get(id) });
          continue;
        }
        if (!known.has(id)) {
          held.push({ team: code, key, id, typed, why: "he is no longer on the team" });
          continue;
        }
        if (outs.includes(id)) {
          held.push({ team: code, key, id, typed, why: "he is Out in that scenario, so his number is not in use" });
          continue;
        }
        const without = structuredClone(p);
        delete without.m[id];
        if (without.a) delete without.a[id];
        const model = minutesOn(team, outs, without).get(id);
        if (!isNum(model)) {
          held.push({
            team: code,
            key,
            id,
            typed,
            why: "the model has no figure for him, so an adjustment would have nothing to ride on",
          });
          continue;
        }
        const adj = Math.round((typed - model) * 1000) / 1000;
        if (Math.abs(adj) > adjustCap) {
          held.push({
            team: code,
            key,
            id,
            typed,
            why: `his number is more than ${adjustCap} minutes from the model's`,
          });
          continue;
        }
        const np = next.pins[key];
        delete np.m[id];
        if (!Object.keys(np.m).length) delete np.m;
        if (adj !== 0) (np.a ??= {})[id] = adj;
        if (next.stamps?.m?.[key]) delete next.stamps.m[key][id];
        mine.push({ team: code, key, id, typed, model, adj });
      }
    }
    // the screen must not move: every scenario of the team is worked before and after, and any difference leaves the whole team as it was
    const moved = keys.some(([key]) => {
      const outs = outsOf(key).filter((id) => known.has(id));
      return !sameMinutes(minutesOn(team, outs, shown[key]), minutesOn(teamFor(t, next), outs, next.pins[key] ?? {}));
    });
    if (moved) {
      for (const [key, p] of keys)
        for (const [id, v] of Object.entries(p.m))
          kept.push({
            team: code,
            key,
            id,
            typed: v,
            why: "converting would have moved a figure on his team, so the team was left as it was",
          });
      continue;
    }
    teams[code] = next;
    converted.push(...mine);
    kept.push(...held);
    setAside.push(...gone);
  }
  return { teams, converted, kept, setAside };
}

// ---------- the retired 11-20 rule, kept here only to read the board as it stood before the switch (never a live rule) ----------
const SIDE = { starter: "starter", bench_plus: "bench", bench: "bench", "B+": "bench" };
const WORD = { starter: "the five", bench: "the bench" };
/** The newest stamped role call on a man in force (the retired console-tier.js changeOn): { at, by } or null. */
function changeOn(team, flips, id) {
  const t = callTimes(team, flips),
    standing = team.role_marks ?? team.tier?.role_marks ?? {};
  if (Object.hasOwn(flips, id) && (!Object.hasOwn(standing, id) || flipWins(t, id, flips[id]))) {
    const f = t.flipAt(id);
    return Number.isFinite(f) ? { at: new Date(f).toISOString(), by: t.byNews(id) ? "news" : "you" } : null;
  }
  const m = t.markAt(id);
  return Object.hasOwn(standing, id) && Number.isFinite(m) ? { at: new Date(m).toISOString(), by: "you" } : null;
}
/**
 * The typed numbers on one scenario that the 11-20 rule (retired typed-aside.js typedDecision) had set aside, so the board showed the model's figure for each: Map id -> why. A number stood when it had no
 * well-formed stamp, when its man had not crossed the starter line since it was typed (Bench and Bench+ one side), when the newest call on him was no later than the number, or when the model had no
 * figure for him in his new role. team: teamFor's with scenario_key; p: the scenario's pins. Pure.
 */
export function setAsideNow(team, outs, p, known) {
  const out = new Map(),
    outSet = new Set(outs),
    flips = liveFlips(team, outSet, p.r),
    bare = { ...structuredClone(p), m: {}, a: {} },
    rows = new Map(scenario(team, outs, bare).rows.map((r) => [r.id, r]));
  for (const id of Object.keys(p.m ?? {})) {
    const stamp = team.stamps?.m?.[team.scenario_key]?.[id] ?? null,
      row = rows.get(id);
    if (!known.has(id) || outSet.has(id) || !row || !stamp || badTypedStamp(stamp)) continue;
    const was = SIDE[stamp.role],
      now = SIDE[row.role];
    if (!was || !now || was === now) continue;
    const change = changeOn(team, flips, id),
      chMs = Date.parse(change?.at ?? "");
    if (Number.isFinite(chMs) && chMs <= Date.parse(stamp.at)) continue;
    if (!isNum(row.min)) continue; // no figure in his new role: his number stood (the money review of 11-20, finding 2)
    out.set(
      id,
      `the 11-20 rule had set it aside (he moved to ${WORD[now]}${change?.by ? ` by ${change.by === "you" ? "your call" : "the news"}` : ""}), so the board showed the model's figure; he follows the model with no adjustment`,
    );
  }
  return out;
}

/** Where the file as it stood is copied before the one write: scenarios.before-adjust.json, or a stamped name beside it when that is taken (never written over). */
function backupPath(slate, nowIso) {
  const dir = path.dirname(scenariosFile(slate)),
    plain = path.join(dir, "scenarios.before-adjust.json");
  return fs.existsSync(plain) ? path.join(dir, `scenarios.before-adjust.${nowIso.replace(/[:.]/g, "-")}.json`) : plain;
}

/**
 * The slate's conversion of whatever typed numbers it still holds: reads the file, converts (convertTypedPins), and only when at least one number converts copies the file as it stood into the slate
 * folder and writes the converted file with its record `adjust` ({ at, converted (how many so far), kept: [{ team, key, id, typed, why }] }). Each number converts once, being typed no longer after;
 * one the model could not carry on this read (no engine figures yet, the man Out there) stays typed and converts on a later read, so a first read made on poor inputs never fixes his numbers for
 * the night. A number the 11-20 rule had set aside goes with no adjustment (the board already showed the model's figure), listed in `set_aside`. Returns { wrote (true when the file was written now),
 * kept (the numbers still typed after this read, every read, so they are shown: typedKeptLine) }, or null with no file or no typed number in it. opts.engineOnly: convertTypedPins'. A file that cannot
 * be read throws (SCENARIOS_UNREADABLE), so nothing is written over it. The kept list is logged on every read that has one.
 */
export function migrateTypedMinutes(slate, inputs, nowMs = Date.now(), opts = {}) {
  let raw;
  try {
    raw = fs.readFileSync(scenariosFile(slate), "utf8");
  } catch (e) {
    if (e?.code === "ENOENT") return null;
    throw e;
  }
  const file = readScenarios(slate);
  const typedLeft = Object.values(file.teams ?? {}).some((rec) =>
    Object.values(rec?.pins ?? {}).some((p) => Object.keys(p?.m ?? {}).length),
  );
  if (!typedLeft) return null;
  const at = new Date(nowMs).toISOString(),
    res = convertTypedPins(file, inputs, opts),
    wrote = res.converted.length > 0 || res.setAside.length > 0;
  if (wrote) {
    const record = {
      at,
      converted: (file.adjust?.converted ?? 0) + res.converted.length,
      set_aside: [...(file.adjust?.set_aside ?? []), ...res.setAside],
      kept: res.kept,
    };
    writeFileAtomic(backupPath(slate, at), raw); // the file as it stood, whole, before the write
    writeScenarios(slate, { ...file, teams: res.teams, adjust: record });
    info("typed minutes turned into adjustments on the model", {
      slate,
      converted: res.converted.length,
      set_aside: res.setAside.length,
      kept: res.kept.length,
    });
  }
  if (res.kept.length)
    warn("typed minutes kept as typed numbers", {
      slate,
      kept: res.kept.map((k) => `${k.team} ${k.id}: ${k.why}`).join("; "),
    });
  return { wrote, kept: res.kept };
}

/** The one short line naming the numbers still typed, for the Player list's foot and the pull dropdown (the review of 12-23, finding 4); null with none. nameOf(id): his name. Pure. */
export function typedKeptLine(kept, nameOf = (id) => id) {
  const seen = new Map();
  for (const k of kept ?? []) if (!seen.has(`${k.team}|${k.id}`)) seen.set(`${k.team}|${k.id}`, k);
  const list = [...seen.values()];
  if (!list.length) return null;
  return `${list.length} typed minutes figure${list.length === 1 ? "" : "s"} could not be turned into an adjustment and stay${list.length === 1 ? "s" : ""} typed: ${list.map((k) => `${k.team} ${nameOf(k.id)} (${k.why})`).join("; ")}`;
}
