// The Console engine's usage figures and the what-if scenario run: the usage start and rate, the implicit flips, the calls and the scenario itself, moved out of console-engine.js.
import { isNum } from "./figures.js?v=9162ceb0d5f7";
import { FLIP_ROLES, liveFlips, resolveRoles } from "./console-roles.js?v=9162ceb0d5f7";
import { oursUse, rolesFromEngine, oursFor, chartUsualNote } from "./console-ours.js?v=9162ceb0d5f7";
import { withStanding, shareRuns } from "./console-tier.js?v=9162ceb0d5f7";
import { scenarioRates } from "./usage-rate.js?v=9162ceb0d5f7";
import {
  TEAM_USAGE,
  TOTAL_ROUNDING,
  usageShareOf,
  RATE_MULTIPLIER,
  LOW_MINUTES,
  own,
  keyOf,
  teamFor,
  emptyPins,
  sharesAmong,
  fitKind,
  pinsOnPlaying,
  tgTonightOf,
  minutesFor,
  handoutNote,
} from "./console-engine.js?v=9162ceb0d5f7";

/** Everything a scenario takes from his work on a team (teamFor's own list of it) with its Outs and pins, as one text: on one unchanged team, the same text is the same scenario. */
const workText = (rec, outs, pins) => JSON.stringify([outs, pins, teamFor({}, rec)]);
/** Scenarios kept at once for one team or one read of the inputs, about 20 KB each; past it all are dropped and made again as they are asked for. */
const KEPT_MAX = 150;
/**
 * scenario() on his work `rec` over the team `t`, worked once for the same team, Outs, pins and work while `kept` (a Map) stands. The caller answers for `kept`: it must go when anything of the team
 * does (console-model.js calcKept, minutes/engine-cache.js). The answer is shared, so it is only read.
 */
export function scenarioKept(kept, t, rec, outs, pins) {
  if (!kept) return scenario(teamFor(t, rec), outs, pins);
  const key = `${t.code}|${workText(rec, outs, pins)}`;
  let res = kept.get(key);
  if (!res) {
    res = scenario(teamFor(t, rec), outs, pins);
    if (kept.size >= KEPT_MAX) kept.clear();
    kept.set(key, res);
  }
  return res;
}
const works = new WeakMap(); // an answer of the Console's inputs -> the scenarios worked on that read of them
/** Names the Map of scenarios an answer of the inputs shares with every other copy of the same kept read (minutes/engine-cache.js). */
export const shareWork = (inputs, kept) => {
  if (inputs && typeof inputs === "object") works.set(inputs, kept);
  return inputs;
};
/** That Map, or null for inputs nobody keeps (each scenario is then worked as asked). */
export const workOf = (inputs) => works.get(inputs) ?? null;

/** Why the usage total misses 100, with the fix; null when it is on it or no man has a figure. Only typed usage can miss: the fit places the rest. */
function usageMiss(total) {
  if (total === null) return null;
  const off = total - TEAM_USAGE;
  if (Math.abs(off) <= TOTAL_ROUNDING) return null;
  if (off > 0) return `Typed usage is ${off.toFixed(1)} over ${TEAM_USAGE}. Lower a typed figure.`;
  return `Every man with a usage figure is typed, ${(-off).toFixed(1)} short of ${TEAM_USAGE}. Raise a typed figure or clear one.`;
}

/** A man's usage before anything is handed out: his Tonight share scaled by his minutes, so his per-minute usage is where it was. */
export function usageStart(p, m, outTonight = false) {
  if (!isNum(p.usg)) return null;
  const m0 = outTonight ? p.healthy : p.min;
  return isNum(m) && isNum(m0) && m0 > 0 ? p.usg * (m / m0) : p.usg;
}

/**
 * The scenario's usage. Each man starts at his Tonight share scaled by his minutes, so a pure minutes change leaves his per-minute usage
 * where it was. What that leaves short of 100 is the real redistribution: it goes out from whoever gave usage up (a man added to the out
 * list, or typed or flipped to 0 minutes), by their shares. Then the fit to 100 around his usage pins. `keep`: rates stay where they are, when nothing
 * but minutes changed, or when a man giving usage up or coming back has no usage figure, since the sums would then read a hole as a shift.
 */
/**
 * The Tonight usage shares as TwoGun's own Tonight has them (tgTonightOf), when it differs from the Console's: { usg: { id: share }, min: (man) => his TwoGun Tonight minutes, skipped: [names] }, or null (no
 * man our feeds have Out whom TwoGun plays, or nobody on that floor with a usage percent). The inputs' shares (console-inputs.js attachUsage) leave our feeds' Outs off the floor; on TwoGun's minutes such a
 * man plays his TwoGun minutes in the base and gives his share up as an added sitter (round 2, item 1). The shares are worked over the men with a usage percent, as attachUsage works them; a man on the
 * floor with none (a two-way man with no league row) has no share and is named (round 2, item 2). Pure.
 */
function tgUsage(team, full, base) {
  const extra = new Set([...full].filter((id) => !base.has(id)));
  if (!extra.size) return null;
  const min = (p) => (extra.has(p.id) ? p.tg_min : p.min),
    floor = team.men.filter((p) => !base.has(p.id) && isNum(min(p)) && min(p) > 0);
  const known = floor.filter((p) => isNum(p.usg_pct)),
    denom = known.reduce((s, p) => s + p.usg_pct * min(p), 0);
  if (!(denom > 0)) return null;
  const usg = Object.fromEntries(
    team.men.map((p) => [
      p.id,
      base.has(p.id)
        ? (p.usg ?? null)
        : known.includes(p)
          ? (TEAM_USAGE * p.usg_pct * min(p)) / denom
          : floor.includes(p)
            ? null
            : (p.usg ?? null),
    ]),
  );
  return { usg, min, skipped: floor.filter((p) => !isNum(p.usg_pct)).map((p) => p.name) };
}

/** G62 (round 2, item 2): the men TwoGun's Tonight usage was shared without, one team-foot sentence, or null. */
const usageSkipNote = (names) =>
  names?.length
    ? `${names.join(", ")} ${names.length === 1 ? "has" : "have"} no usage figure in this season's league table, so TwoGun's Tonight usage is shared without ${names.length === 1 ? "him" : "them"}.`
    : null;

function usageFor(team, outSet, tonightSet0, m, pins, flips) {
  const tonightSet = tgTonightOf(team, tonightSet0),
    tg = tgUsage(team, tonightSet0, tonightSet); // round 2, item 1: on TwoGun's minutes a feed-Out man TwoGun plays gives his usage up as an added sitter
  const usgOf = (p) => (tg ? tg.usg[p.id] : p.usg),
    asTg = (p) => (tg ? { ...p, usg: usgOf(p), min: tg.min(p) } : p);
  const uPins = pinsOnPlaying(team, outSet, pins.u);
  const start = {};
  for (const p of team.men) start[p.id] = outSet.has(p.id) ? 0 : usageStart(asTg(p), m[p.id], tonightSet.has(p.id));
  const gaveUp = team.men.filter(
    (p) =>
      !outSet.has(p.id) &&
      (own(pins.m, p.id) || own(pins.a, p.id) || own(flips, p.id)) &&
      m[p.id] === 0 &&
      !own(uPins, p.id),
  );
  const added = team.men.filter((p) => outSet.has(p.id) && !tonightSet.has(p.id));
  const back = team.men.filter((p) => tonightSet.has(p.id) && !outSet.has(p.id));
  const givers = [...added, ...gaveUp];
  const moved = givers.length > 0 || back.length > 0 || Object.keys(uPins).length > 0;
  const hole = [...givers, ...back].some((p) => !isNum(usgOf(p)));
  const values = { ...start };
  const held = team.men.reduce(
    (s, p) => s + (outSet.has(p.id) ? 0 : own(uPins, p.id) ? uPins[p.id] : (start[p.id] ?? 0)),
    0,
  );
  const short = TEAM_USAGE - held;
  const combo = added.length && outSet.size >= 2 ? team.combos?.[keyOf([...outSet])]?.u : null;
  const takers = team.men.filter((p) => !outSet.has(p.id) && !gaveUp.includes(p));
  if (combo) {
    for (const p of takers) if (own(combo, p.id) && values[p.id] !== null) values[p.id] += combo[p.id];
  } else if (short > 0) {
    const whole = givers.reduce((s, g) => s + (usgOf(g) ?? 0), 0);
    for (const g of givers) {
      if (!(usgOf(g) > 0)) continue;
      for (const [p, f] of sharesAmong(
        team,
        g.id,
        "u",
        takers.filter((x) => !own(uPins, x.id)),
        values,
      ))
        values[p.id] += short * (usgOf(g) / whole) * f;
    }
  }
  const fitted = fitKind(team, outSet, values, uPins, TEAM_USAGE, () => Infinity);
  return {
    shown: fitted,
    rate: fitted,
    keep: !moved || hole,
    asTg,
    tonight: tonightSet,
    note: usageSkipNote(tg?.skipped),
  }; // asTg and tonight: the basis the rates are judged against (round 2, item 1)
}

/**
 * The rate at usage u and minutes m, and whether the multiplier hit an end of its range. Per-minute usage against Tonight's, followed by his scoring share (usageShareOf).
 * Where the usage step applies: usage_x (his per-minute usage over Tonight's) and rate_x (the multiplier held to its range).
 */
export function rateAt(man, u, m, outTonight = false) {
  if (!isNum(man.rate)) return { rate: null, clamped: false };
  const m0 = outTonight ? man.healthy : man.min;
  if (!isNum(u) || !isNum(m) || !isNum(man.usg) || !isNum(m0) || man.usg <= 0 || m < LOW_MINUTES || m0 < LOW_MINUTES)
    return { rate: man.rate, clamped: false };
  return followUsage(man, man.rate, u / m / (man.usg / m0));
}

/** `rate` moved by his scoring share for a usage a minute usageX times the one it stands on, the multiplier held to its range. */
function followUsage(man, rate, usageX) {
  const raw = 1 + usageShareOf(man) * (usageX - 1),
    held = Math.min(RATE_MULTIPLIER.max, Math.max(RATE_MULTIPLIER.min, raw));
  return { rate: rate * held, clamped: held !== raw, usage_x: usageX, rate_x: held };
}

const some = (o) => Object.keys(o ?? {}).length > 0;

/**
 * The team's DK/min in this scenario as the board itself would work them (usage-rate.js scenarioRates on the board's own inputs, team.rate_usage; Adam 1:29 PM 12-16), with what his own usage edits are
 * judged against: { factor, rates, plain }. plain: every man's usage share as it stands with none of his usage edits (a typed usage, a saved usage hand-out or combination), or null when he made none, as
 * then no man's DK/min follows anything but the board's factor. Null where the inputs do not carry the board's (a started team, whose DK/min are frozen; a file made before 12-16; a team the engine could
 * not read): the rates then follow the Console's own usage shares (rateAt). m: the scenario's minutes; mp: its pins; moved: its role moves.
 */
function boardRates(team, outSet, tonightSet, m, mp, moved) {
  const U = team.rate_usage;
  if (!U?.men) return null;
  const on = new Set(team.men.map((p) => p.id));
  const stateOf = (id) => {
    if (!on.has(id)) return id.startsWith("out:") ? { out: true } : null; // an Out man the Console has no row for counts in the team's normal, as on the board
    return outSet.has(id) ? { out: true } : { min: m[id], typed: own(mp.m, id) };
  };
  const edits =
    some(pinsOnPlaying(team, outSet, mp.u)) ||
    [team.handouts, team.combos].some((list) => Object.values(list ?? {}).some((e) => some(e?.u)));
  const bare = (list) => Object.fromEntries(Object.entries(list ?? {}).map(([k, e]) => [k, { ...e, u: undefined }]));
  const without = { ...team, handouts: bare(team.handouts), combos: bare(team.combos) };
  return {
    ...scenarioRates(U, stateOf),
    plain: edits ? usageFor(without, outSet, tonightSet, m, { ...mp, u: {} }, moved).rate : null,
  };
}

/** A man's DK/min by the board's own rule (boardRates' answer B), with his usage edits on top: the board has no typed usage, so his number moves the board's rate by his scoring share. u: usageFor's. */
function onBoardRate(team, p, { B, u, min, pinnedU, wasOut }) {
  const base = B.rates.get(p.id) ?? (isNum(p.rate) ? p.rate : null);
  if (base === null) return { rate: null, clamped: false };
  const typed = u.rate[p.id],
    plain = B.plain?.[p.id];
  const follows = isNum(typed) && isNum(plain) && plain > 0 && min >= LOW_MINUTES && (pinnedU || !u.keep),
    his = follows ? followUsage(p, base, typed / plain) : { rate: base, clamped: false, usage_x: 1 };
  const before = wasOut ? 1 : team.rate_usage.tonight; // a man Out tonight carries his rate with no usage step
  return {
    ...his,
    usage_x: isNum(before) && before > 0 ? (B.factor / before) * his.usage_x : null,
    rate_x: isNum(p.rate) && p.rate > 0 ? his.rate / p.rate : null,
  };
}

/** The DK/min a man has in the scenario: his typed one, then the board's rule, else the Console's own usage sharing. ctx: { team, B, u, min, pinned, wasOut, typedRate }. */
function rateIn(p, { team, B, u, min, pinned, wasOut, typedRate }) {
  if (pinned.d) return { rate: typedRate, clamped: false };
  if (p.rate_source === "typed") return { rate: p.rate, clamped: false }; // a DK/min he typed on the board is held like a pin: no usage scaling
  if (B) return onBoardRate(team, p, { B, u, min, pinnedU: pinned.u, wasOut });
  if (u.keep && !pinned.u) return { rate: isNum(p.rate) ? p.rate : null, clamped: false };
  return rateAt(u.asTg(p), u.rate[p.id], min, u.tonight.has(p.id)); // judged against the Tonight usageFor worked on (TwoGun's own where its minutes are in use: round 2, item 1)
}

export const sum = (rows, k) => {
  const known = rows.map((r) => r[k]).filter(isNum);
  return known.length ? known.reduce((a, b) => a + b, 0) : null;
};

const OFF_SCENARIO = { m: false, a: false, u: false, d: false, p: false, r: false };

/**
 * Men a flip or a mark moved without his touching them (a starter pushed out of the five, a backup pulled in): where the chart names the five, whoever's resolved role differs from the same outs with no flips
 * and who holds no call himself (flips, calls). Outs stay out. { id: role }.
 */
function implicitFlips(team, outSet, flips, roles, calls = {}) {
  if (!rolesFromEngine(team) || (!Object.keys(flips).length && !Object.keys(calls).length)) return {};
  const plain = resolveRoles(team, outSet, {}).roles,
    out = {};
  for (const p of team.men)
    if (
      !outSet.has(p.id) &&
      !own(flips, p.id) &&
      !own(calls, p.id) &&
      roles[p.id] !== plain[p.id] &&
      FLIP_ROLES.includes(roles[p.id])
    )
      out[p.id] = roles[p.id];
  return out;
}

/** A Starter call says the man plays (the round-2 review): a call the five rule benched is at least Bench, never Out of rotation's 0 minutes. */
const playsOn = (call, now) => (call === "starter" && now === "oor" ? "bench" : now);

/**
 * The calls whose minutes follow the role the resolver gave the man (the review of 11-20, money; rounds 1 and 2), { id: { role, why } }:
 * every live flip his resolved role overruled, by his newer standing mark ("your newer standing mark") or by the five-starter rule. His standing marks with no flip over them act inside the engine
 * (console-tier.js withStanding). The roles come from console-roles.js resolveRoles; Out men carry none.
 */
function callsOf(team, flips, roles) {
  const won = withStanding(team, flips),
    out = {};
  const five = "the five-starter rule benched his Starter call";
  for (const [id, r] of Object.entries(flips)) {
    if (roles[id] === r || !FLIP_ROLES.includes(roles[id])) continue;
    const mark = won[id] !== r;
    out[id] = { role: playsOn(mark ? won[id] : r, roles[id]), why: mark ? "your newer standing mark" : five };
  }
  return out;
}
/** Every man whose minutes are a role's figure: the men a call moved (implicit), his flips, and the calls on their resolved roles (callsOf). */
export const movedOf = (implicit, flips, calls) => ({
  ...implicit,
  ...flips,
  ...Object.fromEntries(Object.entries(calls).map(([id, c]) => [id, c.role])),
});

/** The roles_note sentence of a team our engine has no minutes for; why: the engine's reason. */
export const oursMissingNote = (why) =>
  `Our minutes cannot be worked here: ${why ?? "this team has no minutes engine inputs"}, so TwoGun's minutes are in use.`;

/**
 * The scenario: { rows: [{ id, out, role, min, min_basis, min_label (the engine's short basis, tiers.js label; null off the engine), min_median (his flipped minutes hold none of his own games in that role: his team's role average at his position or his all-games average, role-figures.js), usg, rate, formula, proj, pinned: { m, u, d, p, r }, clamped, back_on_zero, missing: [...] }],
 * totals: { min, usg, proj, usg_off, usg_why, proj_missing }, roles_note }. role: console-roles.js's role; min_basis: "typed", a flipped man's role
 * figure basis, or null for the model's. min is the team's total for reference only. usg_off is the difference from 100; a total no man has a figure
 * for is null. usg_why: why typed usage misses 100, with the fix; null when nothing is wrong. Nothing here refuses Apply.
 */
export function scenario(team0, outs = [], pins = emptyPins()) {
  const team = shareRuns({ ...team0, scenario_key: keyOf(outs) }); // the scenario whose pins and stamps these are (console-tier.js callTimes); its own object, so its runs are shared
  const known = new Set(team.men.map((p) => p.id));
  const outSet = new Set(outs.filter((id) => known.has(id))),
    tonightSet = new Set(team.tonight ?? []);
  const flips = liveFlips(team, outSet, pins.r);
  const { roles, note: rolesNote } = resolveRoles(team, outSet, pins.r);
  const benched = callsOf(team, flips, roles),
    implicit = implicitFlips(team, outSet, flips, roles, benched);
  const moved = movedOf(implicit, flips, benched),
    typedIds = [...new Set([...Object.keys(pins.m ?? {}), ...Object.keys(pins.a ?? {})])], // a man with a Console number of his: no Minutes-page number of his is read (console-tier.js)
    flipMoved = implicitFlips(team, outSet, flips, roles); // flipMoved: the men his own flips moved, marks aside (round 2, item 4)
  const mp = pins;
  const mf = minutesFor(team, outSet, tonightSet, mp.m, flips, implicit, typedIds, benched, flipMoved, pins.a ?? {});
  const { minutes: m, basis, model: adjModel, flag, label, median, fromOurs, totalNote, lostNote } = mf;
  const use = oursUse(team),
    clean = oursFor(team, outSet, flips, {}, false, typedIds); // his flips are not read here (no edits), the lineup news's own are (console-tier.js), as on the board
  const oursNote = !use.ok ? oursMissingNote(use.why) : null; // G62: the one place TwoGun's minutes still feed the optimizer, said on the team
  const u = usageFor(team, outSet, tonightSet, m, mp, moved),
    B = boardRates(team, outSet, tonightSet, m, mp, moved);
  const rows = team.men.map((p) => {
    const oc = clean?.[p.id],
      oursFields = {
        ours_min: isNum(oc?.min) ? oc.min : null,
        ours_basis: oc?.basis ?? (use.ok ? "the minutes engine has no inputs for him" : use.why),
        ours_median: false,
        ours_tier: oc?.tier ?? null,
        ours_flag: oc?.flag ?? null,
      };
    if (outSet.has(p.id))
      return {
        id: p.id,
        out: true,
        role: "out",
        ...oursFields,
        min_from_ours: false,
        min_flag: null,
        min_label: null,
        min: 0,
        min_basis: null,
        min_median: false,
        usg: 0,
        rate: isNum(p.rate) ? p.rate : null,
        formula: 0,
        proj: 0,
        pinned: OFF_SCENARIO,
        clamped: false,
        back_on_zero: false,
        missing: [],
      };
    const pinned = {
      m: own(mp.m, p.id),
      a: own(pins.a, p.id),
      u: own(pins.u, p.id),
      d: own(pins.d, p.id),
      p: own(pins.p, p.id),
      r: own(flips, p.id),
    };
    const held = rateIn(p, {
      team,
      B,
      u,
      min: m[p.id],
      pinned,
      wasOut: tonightSet.has(p.id),
      typedRate: pins.d?.[p.id],
    });
    // 0 minutes is 0 points whatever his rate, as the board has it (minutes/figures.js): a known 0 shows 0, and only missing minutes or a missing rate on real minutes leave it blank
    const formula = m[p.id] === 0 ? 0 : isNum(m[p.id]) && isNum(held.rate) ? m[p.id] * held.rate : null;
    const proj = pinned.p ? pins.p[p.id] : formula;
    const backOnZero = tonightSet.has(p.id) && !pinned.m && !pinned.a && !pinned.r && !(m[p.id] > 0);
    const missing = [];
    if (m[p.id] === null) missing.push(basis[p.id] ? `min: ${basis[p.id]}` : "min");
    if (u.shown[p.id] === null) missing.push("usg");
    if (held.rate === null) missing.push("rate");
    if (proj === null) missing.push("proj");
    if (held.clamped) missing.push("rate clamped");
    if (backOnZero) missing.push("back on 0 minutes; pin his minutes");
    return {
      id: p.id,
      out: false,
      role: roles[p.id],
      ...(pinned.a ? { adj: pins.a[p.id], min_model: adjModel[p.id] ?? null } : {}), // his adjustment and the model's figure under it (Adam 6:23 PM 12-23)
      ...oursFields,
      min_from_ours: fromOurs.has(p.id),
      min_flag: flag[p.id] ?? null,
      min_label: label[p.id] ?? null,
      min: m[p.id],
      min_basis: basis[p.id] ?? null,
      min_median: median.has(p.id),
      usg: u.shown[p.id],
      rate: held.rate,
      formula,
      proj,
      pinned,
      clamped: held.clamped,
      usage_x: held.usage_x ?? null,
      rate_x: held.rate_x ?? null,
      back_on_zero: backOnZero,
      missing,
    };
  });
  const playing = rows.filter((r) => !r.out); // a man out is on 0 by the scenario, which says nothing about whether the figure is known
  const min = sum(playing, "min"),
    usg = sum(playing, "usg");
  return {
    rows,
    totals: {
      min,
      usg,
      proj: sum(rows, "proj"),
      usg_off: usg === null ? null : usg - TEAM_USAGE,
      usg_why: usageMiss(usg),
      proj_missing: rows.filter((r) => r.proj === null).length,
      usage_factor: B && !B.missing && isNum(B.factor) ? B.factor : null, // the board's team usage factor in this scenario (usage-rate.js usageFactor), the one its DK/min follow; null where the rates follow the Console's own shares
    },
    roles_note:
      [
        rolesNote,
        oursNote,
        totalNote ?? clean?.totalNote,
        lostNote,
        u.note,
        team.rate_usage?.missing
          ? `DK/min here follow the Console's own usage shares, not the board's: ${team.rate_usage.missing}.`
          : null,
      ]
        .filter(Boolean)
        .join(" ") || null,
    chart_note: clean
      ? chartUsualNote(
          clean,
          (id) => team.men.find((p) => p.id === id)?.name ?? id,
          (id) => team.tier?.men?.[id]?.chart_usual ?? null,
        )
      : null, // the no-games chart usual's own foot note (Ours against the table)
    handout_note: handoutNote(team, use.ok),
  };
}
