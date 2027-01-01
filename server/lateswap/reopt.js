// Re-optimizing by lineup (entries late swap, Adam 11-18): the best few fills for one spot's lineup around its started men, and the pick of
// one of them, which replaces that lineup in every spot holding it; and re-optimizing chosen spots with no removal needed, with a Min % for
// men who must now be in many entries. Pure: no DOM, no fs; the only clock is the Min % planning's time guard, passed in (clock).
import { SLOTS } from "../../slots.js?v=7c2b0eddae84";
import { lineupOf, spotEntries, spotNames, sameLineup, unusableIn } from "./maps.js?v=7c2b0eddae84";
import {
  contextFor,
  nameOf,
  spotBlocks,
  movesBetween,
  frozenWhy,
  frozenProblems,
  lineupProblems,
  holdsMen,
  notAddableWhy,
  outAlert,
  spotPins,
  isBoardOut,
} from "./entry-state.js?v=7c2b0eddae84";
import {
  refused,
  keptFill,
  fillArgs,
  runFill,
  menKey,
  readGames,
  readKeep,
  assignLineup,
  readScope,
  readLimits,
  atLimit,
  entriesWith,
  overMax,
  noteOverMax,
  maxNotes,
  refill,
  flagged,
  moved,
  confirmFirst,
  holds,
  fillScore,
} from "./actions.js?v=7c2b0eddae84";
import { planMinimum, PLAN_MAX_MS, minEntries } from "./min-pct.js?v=7c2b0eddae84";
import { excludedOk, excludedFor, spotModeOf, manFor, marksGap } from "./board-excludes.js?v=7c2b0eddae84";
import { readSettings, logicPlan, isSeed, MAX_SEED, isNotPlaying, playUnknown } from "../lineup/optimize.js?v=7c2b0eddae84";
import { ruleLabel } from "../lineup/collisions.js?v=7c2b0eddae84";
import { ownHits, ruleMet, ruleWords } from "../../own-rules.js?v=7c2b0eddae84";
import { shortName } from "../../card-row.js?v=7c2b0eddae84";

export const MAX_OPTIONS = 10;
const isIds = (a) => Array.isArray(a) && a.every((id) => typeof id === "string");

/** A lineup's totals from the newest pull: { proj, salary, own }, each null when any man's figure is missing (never a partial sum or zero).
 *  mode: the spot's, whose thumbs the projection carries (board-excludes.js manFor); none reads the shared rows (GPP's thumbs). */
export function totalsOf(lineup, ctx, mode = null) {
  const men = lineup.map((id) => (id == null ? null : mode ? manFor(ctx, id, mode) : ctx.man(id)));
  const sum = (k) =>
    men.length === SLOTS.length && men.every((p) => Number.isFinite(p?.[k]))
      ? Math.round(men.reduce((t, p) => t + p[k], 0) * 100) / 100
      : null;
  return { proj: sum("projection"), salary: sum("salary"), own: sum("proj_own") };
}

/** The other spots of the same mode holding exactly this spot's lineup (same 8 men, same slots): Adam thinks of it as one lineup. A blank
 *  lineup is shared by none; a spot of the other mode never is (its thumbs, stars, excludes and limits are its own, Adam 11-20). */
export function sharingSpots(state, spot) {
  const mine = lineupOf(state, spot),
    mode = spotModeOf(state, spot);
  if (mine.some((id) => id == null)) return [];
  return spotNames(state).filter(
    (s) => s !== spot && spotModeOf(state, s) === mode && sameLineup(lineupOf(state, s), mine),
  );
}

/** A spot's mode for the Max % (each mode obeys its own): the run's mode, else the spot row's, else its name's. */
const modeTest = (state, mode) => (spot) => spotModeOf(state, spot, mode);

/** The Max % across the set for a pick of this spot's lineup (review F3 11-19): { limits, overLimit } or { error }. overLimit: the men a
 *  pick would carry past their Max, counting every spot taking the pick (this one and those sharing its lineup) as one (actions.js atLimit). */
function pickLimits(state, spot, targets, ctx, exposure, modeOf) {
  const limits = readLimits(state, exposure, ctx, modeOf);
  if (limits.error) return { error: limits.error };
  return {
    limits,
    overLimit: atLimit(
      limits,
      state,
      spot,
      [],
      ctx,
      null,
      targets.filter((t) => t !== spot),
    ),
  };
}

/** The men to take out who cannot leave, in one sentence each. */
function stuckNotes(remove, before, spot, ctx, entries) {
  const stuck = remove.filter((id) => frozenWhy(id, ctx) && before.includes(id));
  return stuck.length
    ? [stuck.map((id) => `${nameOf(id, ctx, entries)} stays in ${spot}: ${frozenWhy(id, ctx)}.`).join(" ")]
    : [];
}

/** The men a fill (fillArgs' fields) could not weigh: a tip that cannot be read, a held man with no projection. */
function figureNotes(f, ctx, entries) {
  const leftUntimed = [...ctx.untimed].filter((id) => !f.stays.has(id));
  return [
    ...(leftUntimed.length
      ? [`Left out, tip time unreadable: ${leftUntimed.map((id) => nameOf(id, ctx)).join(", ")}.`]
      : []),
    ...(f.scoreless.length
      ? [
          `No projection for ${f.scoreless.map((id) => nameOf(id, ctx, entries)).join(", ")}: he counts for salary, team and game, and the totals are missing.`,
        ]
      : []),
  ];
}

/**
 * Options for one spot's lineup: the best `count` (1 to 10, default 5) distinct fills, frozen men kept in their exact slots and every open
 * slot re-filled on the newest projections, any slot a man's positions allow. args: { spot, count?, remove?, excluded?, excludedGames?, mode?,
 * settings?, settingsByMode?, exposure?, slate, nowMs }. remove: men to leave out (a frozen one stays, and the notes say so). exposure: the
 * Max % across the set, each mode's own (actions.js exposureByMode); a man the pick would carry past it is left out of every option and named. Nothing is saved.
 * Returns { spot, current: { lineup, proj, salary, own }, options: [{ lineup, proj, salary, own, proven, moves, current, sameSlots }],
 * sharedWith, notes, error }; current is true when an option holds the same men as the lineup now.
 */
export function spotOptions(state, args) {
  const {
    spot,
    count = 5,
    remove = [],
    keep = null,
    excluded = [],
    excludedGames = null,
    mode = null,
    settings = null,
    settingsByMode = null,
    exposure = null,
    slate,
    nowMs,
  } = args ?? {};
  const fail = (error) => ({ spot: spot ?? null, current: null, options: [], sharedWith: [], notes: [], error });
  const { ctx, error } = contextFor(state, slate, nowMs);
  if (error) return fail(error);
  if (!spotNames(state).includes(spot)) return fail(`No such spot: ${JSON.stringify(spot ?? null)}.`);
  if (!Number.isInteger(count) || count < 1 || count > MAX_OPTIONS) return fail(`Ask for 1 to ${MAX_OPTIONS} options.`);
  if (!isIds(remove) || !excludedOk(excluded)) return fail("Men to remove or exclude must be lists of DraftKings ids.");
  const gm = readGames(excludedGames, ctx);
  if (gm.error) return fail(gm.error);
  const blocks = spotBlocks(state, spot, ctx);
  if (blocks.length) return fail(blocks.join(" "));
  const sm = spotModeOf(state, spot, mode),
    gap = marksGap(ctx, sm) ?? settingsByMode?.[sm]?.refuse ?? null; // or that mode's saved logic rules unreadable on the screen (screen-ops.js boardState)
  if (gap) return fail(gap);
  const kept = readKeep(keep == null ? null : { [spot]: keep }, [spot], remove, ctx);
  if (kept.error) return fail(kept.error);
  const lim = pickLimits(state, spot, [spot, ...sharingSpots(state, spot)], ctx, exposure, modeTest(state, mode));
  if (lim.error) return fail(lim.error);
  const before = lineupOf(state, spot),
    entries = spotEntries(state, spot);
  const run = (a) => runFill({ ...a, settings: { ...a.settings, count } });
  const f = keptFill(
    state,
    spot,
    ctx,
    {
      out: new Set([...unusableIn(state, spot), ...excludedFor(excluded, spotModeOf(state, spot, mode)), ...remove]),
      keep: kept.of(spot),
      mode,
      settings,
      settingsByMode,
      games: gm.games,
      overLimit: lim.overLimit,
    },
    run,
  );
  const r = f.fill,
    notes = [...gm.notes, ...kept.notes, ...f.keptNotes];
  notes.push(
    ...maxNotes(
      [...lim.overLimit].filter(
        (id) => !f.stays.has(id) && !f.notAddable.has(id) && ctx.byId.has(id) && !isBoardOut(ctx.byId.get(id)),
      ),
      lim.limits.of(spot),
      ctx,
    ),
  );
  notes.push(...stuckNotes(remove, before, spot, ctx, entries));
  if (!r.lineups) return { ...fail(`No legal lineup for ${spot}: ${r.why}`), notes };
  if (r.note) notes.push(r.note);
  notes.push(...figureNotes(f, ctx, entries));
  // The engine's last guard, as every re-fill has it: a fill that would move a started man or is illegal is never offered, and is counted.
  const good = r.lineups.filter(
    (l) =>
      !entries.filter(holdsMen).some((e) => frozenProblems(e, l.ids, ctx).length) && !lineupProblems(l.ids, ctx).length,
  );
  if (good.length < r.lineups.length)
    notes.push(
      `${r.lineups.length - good.length} of the ${r.lineups.length} fills found would move a started man or break a rule, so they are not offered.`,
    );
  if (good.length < count)
    notes.push(
      `Only ${good.length} different legal ${good.length === 1 ? "lineup" : "lineups"} came back of the ${count} asked for.`,
    );
  const nowKey = menKey(before.filter((id) => id != null));
  const options = good.map((l) => ({
    lineup: l.ids,
    ...totalsOf(l.ids, ctx, sm),
    proven: l.proven,
    ...(l.boost ? { boost: l.boost } : {}), // his raises and cuts: the total this fill was chosen on and the rules that fired (the row's With rules line)
    moves: movesBetween(before, l.ids, ctx, entries),
    current: menKey(l.ids) === nowKey,
    sameSlots: sameLineup(before, l.ids),
  }));
  if (options[0]?.current) notes.push("The best fill holds the men this lineup already has.");
  return {
    spot,
    current: { lineup: before, ...totalsOf(before, ctx, sm) },
    options,
    sharedWith: sharingSpots(state, spot),
    notes,
    error: null,
  };
}

/**
 * The picked option replaces the lineup everywhere it is: this spot and every other spot holding exactly the same lineup now. args: { spot,
 * lineup (8 dk_ids in SLOTS order), proven?, remove?, confirmOut?, slate, nowMs }. Each spot goes through assignLineup's own checks (frozen
 * men exact, Out or gone asks first); a spot that refuses is flagged amber with its reason and the rest still change. When any spot asks
 * about an Out or gone man, nothing changes until the same call comes with confirmOut. remove: the men this pick took out, marked out of
 * each spot it changed that held them, as a removal is. The sent lineup is checked again per spot against what Adam set (excluded,
 * excludedGames, keep { spot: [dk_id] }): a man of an excluded game or excluded on the board who is not frozen or kept there, or a kept man
 * left out, flags that spot amber with the reason; so does a man in a free slot who is on the take-out list (takeOut, the saved list) or was
 * taken out of that spot earlier. exposure: the Max % across the set; a man the pick carries past his Max is named in overMax and on his
 * spots' notes. notes: the board's notes (what it could not apply), put on every outcome. { state, outcomes, overMax, error }.
 */
export function pickOption(state, args) {
  const {
    spot,
    lineup,
    proven = null,
    remove = [],
    excluded = [],
    noIds = [],
    excludedGames = null,
    keep = null,
    takeOut = [],
    exposure = null,
    mode = null,
    notes: boardNotes = [],
    confirmOut = false,
    slate,
    nowMs,
  } = args ?? {};
  const { ctx, error } = contextFor(state, slate, nowMs);
  if (error) return refused(state, error);
  if (!spotNames(state).includes(spot)) return refused(state, `No such spot: ${JSON.stringify(spot ?? null)}.`);
  if (!isIds(lineup) || lineup.length !== SLOTS.length || lineup.some((id) => !id))
    return refused(state, `A lineup is ${SLOTS.length} DraftKings ids in slot order.`);
  if (!isIds(remove) || !excludedOk(excluded) || !isIds(noIds) || !isIds(takeOut))
    return refused(state, "Men to remove or exclude must be lists of DraftKings ids.");
  const gm = readGames(excludedGames, ctx);
  if (gm.error) return refused(state, gm.error);
  const targets = [spot, ...sharingSpots(state, spot)];
  const limits = readLimits(state, exposure, ctx, modeTest(state, mode));
  if (limits.error) return refused(state, limits.error);
  const kept = readKeep(keep, targets, [], ctx);
  if (kept.error) return refused(state, kept.error);
  const problem = (t) =>
    pickProblem(state, t, lineup, ctx, {
      excluded: excludedFor(excluded, spotModeOf(state, t, mode)),
      noIds,
      games: gm.games,
      keep: kept.of(t),
      takeOut,
    });
  const one = (st, t, ok) => assignLineup(st, { spot: t, lineup, proven, confirmOut: ok, slate, nowMs });
  if (!confirmOut) {
    const asks = targets
      .filter((t) => !problem(t))
      .map((t) => one(state, t, false).outcomes[0])
      .filter((o) => o?.status === "confirm");
    if (asks.length) return { state, outcomes: asks, overMax: [], error: null };
  }
  let s = state;
  const outcomes = [];
  for (const t of targets) {
    const before = lineupOf(s, t),
      why = problem(t);
    if (why) {
      outcomes.push(flagged(s, t, why, { amber: true, notes: [...boardNotes] }));
      continue;
    }
    const r = one(s, t, confirmOut);
    if (r.error) return refused(state, r.error);
    const o = r.outcomes[0];
    o.notes = [
      ...boardNotes,
      ...o.notes,
      ...(t !== spot ? [`It held the same lineup as ${spot}, so it took the same pick.`] : []),
    ];
    s = r.state;
    const gone = o.status === "changed" ? remove.filter((id) => before.includes(id) && !lineup.includes(id)) : [];
    if (gone.length) s = { ...s, unusable: { ...s.unusable, [t]: [...new Set([...unusableIn(s, t), ...gone])] } };
    outcomes.push(o);
  }
  const over = overMax(limits, s, ctx);
  return { state: noteOverMax(s, outcomes, over), outcomes, overMax: over, error: null };
}

export const MAX_ROLLS = 20;
/** The most searches one new lineup may take trying sets of rules to break, fewest first; past it, rules are put back one at a time (closestFill), one search or two for each. */
export const MAX_RULE_TRIES = 40;
const N = SLOTS.length;
const countOf = (men, test) => men.filter(test).length;
const menWords = (n) => `${n} ${n === 1 ? "man" : "men"}`;

/**
 * His rules on one name's lineup that may be broken when no lineup meets them all: [{ kind, key (as optimize()'s collision names it), words, holds(men), drop(run) -> run, lift?(run, held) -> run }]. A run is { settings,
 * freed (men let past their Max %) }. holds judges a full lineup by the rule as he set it; lift eases a rule the held men alone already break, no further than they need.
 * s: his settings as the optimizer reads them. over: the men at their Max %; limit: their limits (readLimits). A held man's break of a logic rule needs no lift: the
 * optimizer sets such a rule aside itself.
 */
function rulesOf(s, mode, over, limit, ctx, logicBroken, carried) {
  const rules = [];
  const set = (part) => (run) => ({ ...run, settings: { ...run.settings, ...part(run.settings) } });
  const side = (key, at, limitSide, v) =>
    set((st) => ({ [key]: { ...st[key], [at]: { ...st[key][at], [limitSide]: v } } }));
  for (const [key, field] of [
    ["teamOverrides", "team"],
    ["gameOverrides", "game"],
  ])
    for (const [at, o] of Object.entries(s[key])) {
      const here = (p) => p[field] === at;
      // Dropped to 0 or a whole lineup, not removed: a team with no limit of its own would fall under the general one.
      if (o.min > 0)
        rules.push({
          kind: `${field}Min`,
          key: at,
          words: `at least ${menWords(o.min)} from ${at}`,
          holds: (men) => countOf(men, here) >= o.min,
          drop: side(key, at, "min", 0),
        });
      if (o.max != null && o.max < N)
        rules.push({
          kind: `${field}Max`,
          key: at,
          words: `at most ${menWords(o.max)} from ${at}`,
          holds: (men) => countOf(men, here) <= o.max,
          drop: side(key, at, "max", N),
          lift: (run, held) => side(key, at, "max", countOf(held, here))(run),
        });
    }
  const general = (limitSide, ok) => (men) =>
    men.every((p) => s.teamOverrides[p.team]?.[limitSide] != null || ok(countOf(men, (q) => q.team === p.team)));
  if (s.teamMin > 1)
    rules.push({
      kind: "allMin",
      key: null,
      words: `Team min ${s.teamMin}`,
      holds: general("min", (c) => c >= s.teamMin),
      drop: set(() => ({ teamMin: 0 })),
    });
  if (s.teamMax < N) {
    const holds = general("max", (c) => c <= s.teamMax);
    rules.push({
      kind: "allMax",
      key: null,
      words: `Team max ${s.teamMax}`,
      holds,
      drop: set(() => ({ teamMax: N })),
      lift: (run, held) =>
        [...new Set(held.map((p) => p.team))]
          .filter((team) => !holds(held.filter((p) => p.team === team)))
          .reduce(
            (r, team) =>
              side(
                "teamOverrides",
                team,
                "max",
                countOf(held, (p) => p.team === team),
              )(r),
            run,
          ),
    });
  }
  if (s.maxTotalOwn != null) {
    const noCap = set(() => ({ maxTotalOwn: null }));
    rules.push({
      kind: "cap",
      key: null,
      words: `Max total ownership ${s.maxTotalOwn}%`,
      holds: (men) =>
        men.every((p) => Number.isFinite(p.proj_own)) &&
        men.reduce((t, p) => t + p.proj_own, 0) <= s.maxTotalOwn + 1e-6,
      drop: noCap,
      lift: noCap,
    });
  }
  s.ownRules.forEach((rule, x) => {
    const hits = (men) => countOf(men, (p) => ownHits(p.proj_own, rule));
    const to = (next) => set((st) => ({ lowOwned: st.lowOwned.map((r, i) => (i === x ? next : r)) }));
    rules.push({
      kind: "own",
      key: x,
      words: `the ownership rule ${ruleWords(rule)}`,
      holds: (men) => ruleMet(rule, hits(men)),
      drop: to(null),
      ...(rule.dir === "max" ? { lift: (run, held) => to({ ...rule, count: hits(held) })(run) } : {}),
    });
  });
  s.logic.forEach((rule, x) => {
    if (!rule.on) return;
    // A rule's raises and cuts only score a lineup, so they never leave it with none: they stay when its limits are dropped.
    const boosts = rule.kind === "if" ? rule.then.filter((e) => e.type === "boost") : [];
    if (rule.kind === "if" && boosts.length === rule.then.length) return;
    rules.push({
      kind: "rule",
      key: x,
      words: `the rule ${ruleLabel(rule)}`,
      holds: (men) => !logicBroken(rule, men),
      drop: set((st) => ({
        logic: st.logic.map((r, i) => (i !== x ? r : boosts.length ? { ...r, then: boosts } : { ...r, on: false })),
      })),
    });
  });
  for (const id of over) {
    const { entries, sure } = carried(id),
      most = limit.maxOf.get(id),
      of = `of ${limit.total} ${mode} ${limit.total === 1 ? "entry" : "entries"}`,
      who = shortName(nameOf(id, ctx));
    rules.push({
      kind: "max",
      key: id,
      words: sure
        ? `${who} in ${entries} ${of}, your max is ${most} (${limit.pct.get(id)}%)`
        : `${who} over your max of ${most} ${of} (${limit.pct.get(id)}%)`, // lineups still to roll may take him too
      holds: (men) => !men.some((p) => p.dk_id === id),
      drop: (run) => ({ ...run, freed: new Set([...run.freed, id]) }),
    });
  }
  return rules;
}

/** Whether eight men break one of his logic rules: (rule, men) -> true or false. The optimizer's own reading, with the eight as men held; a stack is counted here, since
 *  the optimizer leaves out a team its held men stack with no room for the bring-back and says the rule stays on for the others. */
function logicTest(players, mode, exSet) {
  const pool = players.filter((p) => !exSet.has(p.dk_id) && !isNotPlaying(p) && !playUnknown(p));
  return (rule, men) => {
    if (rule.kind === "stack")
      return [...new Set(men.map((p) => p.team))].some((team) => {
        if (rule.team != null && rule.team !== team) return false;
        const mine = men.filter((p) => p.team === team);
        const opp = players.find((p) => p.game === mine[0].game && p.team !== team)?.team;
        return opp != null && mine.length >= rule.n && countOf(men, (p) => p.team === opp) < rule.back;
      });
    const ids = new Set(men.map((p) => p.dk_id));
    const plan = logicPlan([rule], {
      players: [...players, ...men.filter((m) => !players.some((p) => p.dk_id === m.dk_id))],
      lockedMen: men,
      pool: pool.filter((p) => !ids.has(p.dk_id)),
      skipped: [],
      exSet,
      held: "in it",
      mode,
      count: 1,
      oneByOne: true,
    });
    return plan.state.rows[0].state === "held_won";
  };
}

/** Every choice of k of the items, in order. */
function* choices(items, k, from = 0) {
  if (k === 0) yield [];
  else
    for (let i = from; i <= items.length - k; i++)
      for (const rest of choices(items, k - 1, i + 1)) yield [items[i], ...rest];
}
const choicesCount = (n, k) => Array.from({ length: k }, (_, i) => (n - i) / (i + 1)).reduce((t, v) => t * v, 1);

/**
 * The best fill that breaks the fewest of his rules: { fill, drops, unique } or null when there is none even with every rule dropped. look(drops, unique) -> a fill or null
 * is one search with those rules dropped, differing by that many men; better(a, b) picks between two fills that drop as many. Rules are dropped none at a time, then one,
 * then two, and so on. clashes: sets of rules known to leave no lineup, which look adds to as it learns them; a choice that drops none of such a set is passed over unsearched.
 * After MAX_RULE_TRIES choices searched every rule is dropped and each is put back where a lineup still exists. In each step his Min unique comes first; when men are held
 * (tight) it gives way before a rule does, down to one man, and with nobody held only once no rule is left to drop.
 */
function closestFill(rules, minUnique, tight, look, better, clashes) {
  let tries = 0;
  const hopeless = (drops) => clashes.some((set) => !set.some((rule) => drops.includes(rule)));
  for (const low of tight ? [1] : [...new Set([minUnique, 1])]) {
    const high = tight ? minUnique : low;
    /** One choice at the most men it allows: his Min unique, else the most under it. */
    const widest = (drops) => {
      if (hopeless(drops)) return null;
      tries++;
      let fill = look(drops, high);
      if (fill) return { fill, drops, unique: high };
      if (high === low || hopeless(drops)) return null;
      const least = look(drops, low);
      if (!least) return null;
      for (let unique = high - 1; unique > low; unique--)
        if ((fill = look(drops, unique))) return { fill, drops, unique };
      return { fill: least, drops, unique: low };
    };
    const whole = widest([]);
    if (whole) return whole;
    if (!rules.length || !look(rules, low)) continue;
    for (let k = 1; k < rules.length && choicesCount(rules.length, k) < 100_000 && tries < MAX_RULE_TRIES; k++) {
      let top = null;
      for (const drops of choices(rules, k)) {
        if (tries >= MAX_RULE_TRIES) break;
        const hit = widest(drops);
        if (hit && (!top || hit.unique > top.unique || (hit.unique === top.unique && better(hit.fill, top.fill))))
          top = hit;
      }
      if (top) return top;
    }
    let hit = widest(rules);
    for (const rule of rules) hit = widest(hit.drops.filter((d) => d !== rule)) ?? hit;
    return hit;
  }
  return null;
}

const sharedMen = (a, b) => a.filter((id) => b.includes(id)).length;

/**
 * New lineups for one name, proposed and never applied (applyRoll applies one): each differs from every lineup in avoid and from the others here by his Min unique. args:
 * { spot, count? (1 to MAX_ROLLS), locks?, excludes?, takeOut?, variance?, seed?, avoid?, pending?, excluded?, excludedGames?, mode?, settings?, settingsByMode?, exposure?,
 * avoidSame?, slate, nowMs }. avoidSame: lineups never to repeat, one man different being enough. locks: men who must be in it, in the lineup now or not, in any slot (one he excluded on the board is used: the lock is this lineup's own word); excludes and
 * takeOut: men who must not be. A started man stays in his slot whatever these say, and a started man outside the lineup is refused as a lock. avoid: lineups of ids, an
 * empty slot ignored; the lineup the name holds now is avoided only when it is in the list. pending: other names about to be rolled too, whose open men do not count
 * toward a Max % yet. settings carry his minUnique and variancePct; count, pinned and exposure in them are not read. variance scores a GPP roll as his GPP build does, by
 * his variancePct; Cash never. The same seed gives the same lineups; without one a seed is drawn, and it is returned.
 * When no lineup meets every rule the fewest are broken (closestFill) and each lineup's broke names those it breaks, judged on its men. Never broken: DraftKings' rules,
 * started men in their slots, locks, excludes, and being different.
 * Returns { spot, mode, seed (null with no variance), current: { lineup, proj, salary, own }, lineups: [{ lineup, proj, salary, own, proven, boost?, moves, out, in
 * ([{ dk_id, name }]), broke: [words], differs (the fewest men it differs by, null with nothing to differ from), uniqueWhy (words when that is under his Min unique, else
 * null), current }], notes, error }, fewest rules broken first, then best projection. error with no
 * lineups says why there are none.
 */
export function rollLineup(state, args) {
  const {
    spot,
    count = 1,
    locks = [],
    excludes = [],
    takeOut = [],
    variance = false,
    seed: givenSeed = null,
    avoid = [],
    pending = [],
    excluded = [],
    excludedGames = null,
    mode = null,
    settings = null,
    settingsByMode = null,
    exposure = null,
    avoidSame = [],
    slate,
    nowMs,
  } = args ?? {};
  const notes = [];
  const fail = (error) => ({
    spot: spot ?? null,
    mode: null,
    seed: null,
    current: null,
    lineups: [],
    notes,
    error,
  });
  const { ctx, error } = contextFor(state, slate, nowMs);
  if (error) return fail(error);
  if (!spotNames(state).includes(spot)) return fail(`No such spot: ${JSON.stringify(spot ?? null)}.`);
  if (!Number.isInteger(count) || count < 1 || count > MAX_ROLLS) return fail(`Ask for 1 to ${MAX_ROLLS} lineups.`);
  if (![locks, excludes, takeOut, pending].every(isIds) || !excludedOk(excluded))
    return fail(
      "Men to lock, exclude or take out must be lists of DraftKings ids, and the names being rolled a list of names.",
    );
  const lineupLists = (v) =>
    Array.isArray(v) && v.every((l) => Array.isArray(l) && l.length <= N && isIds(l.filter((id) => id != null)));
  if (!lineupLists(avoid) || !lineupLists(avoidSame))
    return fail(`The lineups to differ from must be lists of at most ${N} DraftKings ids.`);
  if (typeof variance !== "boolean") return fail("Variance must be on or off.");
  if (givenSeed !== null && !isSeed(givenSeed)) return fail(`The seed must be a whole number from 0 to ${MAX_SEED}.`);
  const gm = readGames(excludedGames, ctx);
  if (gm.error) return fail(gm.error);
  notes.push(...gm.notes);
  const blocks = spotBlocks(state, spot, ctx);
  if (blocks.length) return fail(blocks.join(" "));
  const runMode = spotModeOf(state, spot, mode),
    given = settingsByMode?.[runMode] ?? settings ?? {},
    gap = marksGap(ctx, runMode) ?? given.refuse ?? null;
  if (gap) return fail(gap);
  const pins = spotPins(state, spot, ctx),
    entries = spotEntries(state, spot),
    before = lineupOf(state, spot);
  const names = (ids) => ids.map((id) => nameOf(id, ctx, entries)).join(", ");
  const offSlate = [...new Set([...locks, ...excludes])].filter((id) => !ctx.man(id));
  if (offSlate.length) return fail(`${offSlate.join(", ")}: not on this slate, so nothing was rolled.`);
  const both = locks.filter((id) => excludes.includes(id) || takeOut.includes(id));
  if (both.length) return fail(`${names(both)}: locked and left out of this lineup at once; pick one.`);
  const lateLock = locks.filter((id) => !(id in pins) && (!ctx.byId.has(id) || notAddableWhy(id, ctx)));
  if (lateLock.length)
    return fail(
      lateLock
        .map(
          (id) =>
            notAddableWhy(id, ctx) ?? `${nameOf(id, ctx)} is no longer on the newest pull, so he cannot be locked.`,
        )
        .join(" "),
    );
  const { count: _count, pinned: _pinned, exposure: _exposure, ...his } = given;
  const s0 = readSettings(
    runMode,
    { ...his, variancePct: variance ? (his.variancePct ?? null) : null },
    new Set(ctx.players.map((p) => p.team)),
    new Set(ctx.players.map((p) => p.game)),
  );
  if (s0.error) return fail(s0.error);
  const s = s0.s,
    varied = s.variancePct != null;
  if (variance && !varied)
    notes.push(
      runMode === "Cash" ? "Cash takes no variance." : "Your GPP variance is 0, so these are the best by projection.",
    );
  const seed = varied ? (givenSeed ?? Math.floor(Math.random() * (MAX_SEED + 1))) : null;
  const limits = readLimits(state, exposure, ctx, modeTest(state, mode));
  if (limits.error) return fail(limits.error);
  const over = atLimit(limits, state, spot, pending, ctx);

  const boardOut = excludedFor(excluded, runMode);
  const base = {
    out: new Set([...unusableIn(state, spot), ...boardOut, ...excludes, ...takeOut]),
    keep: locks,
    mode,
    games: gm.games,
  };
  const f = fillArgs(state, spot, ctx, base);
  const lockedAnyway = f.lock.filter((id) => boardOut.includes(id) || gm.games.has(ctx.man(id)?.game));
  if (lockedAnyway.length)
    notes.push(`Used though excluded on the board, since he is locked in this lineup: ${names(lockedAnyway)}.`);
  notes.push(...stuckNotes([...takeOut, ...excludes], before, spot, ctx, entries));
  notes.push(...figureNotes(f, ctx, entries));
  const manOf = (id) => manFor(ctx, id, runMode);
  const held = [...f.stays].map(manOf);
  const exSet = new Set(f.args.excluded);
  const carried = (id) => entriesWith(id, limits, state, spot, pending, ctx);
  const rules = rulesOf(s, runMode, over, limits.of(spot), ctx, logicTest(f.args.players, runMode, exSet), carried);
  // A man at his Max who could not be added anyway is no rule to try dropping.
  const usable = (id) =>
    !f.stays.has(id) &&
    !f.notAddable.has(id) &&
    !exSet.has(id) &&
    ctx.byId.has(id) &&
    !isNotPlaying(manOf(id)) &&
    !playUnknown(manOf(id));
  const barred = [...over].filter(usable);
  const droppable = rules.filter((r) => r.kind !== "max" || usable(r.key));
  const start = rules
    .filter((r) => r.lift && !r.holds(held))
    .reduce((run, r) => r.lift(run, held), {
      settings: {
        ...his,
        count: 1,
        teamMax: s.teamMax,
        teamMin: s.teamMin,
        teamOverrides: s.teamOverrides,
        gameOverrides: s.gameOverrides,
        maxTotalOwn: s.maxTotalOwn,
        lowOwned: s.ownRules,
        // Read on one lineup, a shared rule asks for it here: held like any other, or broken by name.
        logic: s.logic.map(({ share: _share, ...rule }) => rule),
        variancePct: s.variancePct,
      },
      freed: new Set(),
    });

  const sameLists = avoidSame.map((l) => l.filter((id) => id != null)),
    others = avoid.map((l) => l.filter((id) => id != null)),
    made = [];
  let refusal = null, // the optimizer could not start, which no dropped rule mends
    lastWhy = null,
    unsure = false;
  const search = (drops, unique, avoiding, same = sameLists) => {
    if (refusal) return null;
    const run = drops.reduce((r, rule) => rule.drop(r), start);
    const r = runFill(
      fillArgs(state, spot, ctx, {
        ...base,
        settings: { ...run.settings, lowOwned: run.settings.lowOwned.filter(Boolean), minUnique: unique },
        overLimit: new Set([...over].filter((id) => !run.freed.has(id))),
        seed: varied ? (seed + made.length * 2654435761) % (MAX_SEED + 1) : null, // each lineup of a roll varies the projections anew
        avoid: avoiding,
        avoidSame: same,
      }).args,
    );
    if (r.refused) refusal = r.why;
    if (r.collision) {
      // A man held back by his Max % may be the way out too, so he stands in the set beside the settings that collide.
      const at = run.settings.lowOwned.flatMap((rule, i) => (rule ? [i] : []));
      const named =
        ({ kind, key }) =>
        (rule) =>
          rule.kind === kind && rule.key === (kind === "own" ? at[key] : key);
      const set = [
        ...r.collision.map((c) => droppable.find(named(c))),
        ...droppable.filter((rule) => rule.kind === "max" && !drops.includes(rule)),
      ];
      if (set.every(Boolean)) clashes.push(set);
    }
    if (r.lineups) return { ...r.lineups[0], note: r.note };
    lastWhy = r.why;
    if (!drops.length && /within its budget|Search stopped|No lineup was found/.test(r.why)) unsure = true;
    return null;
  };
  const clashes = []; // the sets of his rules the searches showed leave no lineup here
  const dead = new Set(); // what found nothing stays that way: every lineup made only adds one more to differ from
  const look = (drops, unique) => {
    const key = `${unique}|${drops.map((d) => droppable.indexOf(d)).join()}`;
    if (dead.has(key)) return null;
    const r = search(drops, unique, [...others, ...made.map((m) => m.ids)]);
    if (!r) {
      dead.add(key);
      return null;
    }
    const men = r.ids.map(manOf);
    return {
      ...r,
      score: fillScore(r.ids, ctx, runMode),
      broke: rules.filter((rule) => !rule.holds(men)).map((rule) => rule.words),
    };
  };
  const better = (a, b) => (a.broke.length - b.broke.length || b.score - a.score) < 0;
  while (made.length < count) {
    const hit = closestFill(droppable, s.minUnique, held.length > 0, look, better, clashes);
    if (!hit) break;
    const { fill } = hit,
      all = [...others, ...made.map((m) => m.ids)];
    // The last guards: never a repeat, a moved started man, a missing lock or an illegal lineup, whatever the search says.
    const wrong = [
      ...([...all, ...sameLists].some((l) => sharedMen(fill.ids, l) === N) ? ["it repeats another lineup"] : []),
      ...(locks.some((id) => !fill.ids.includes(id)) ? ["a locked man is missing"] : []),
      ...(fill.ids.some((id) => exSet.has(id)) ? ["it holds an excluded man"] : []),
      ...entries.filter(holdsMen).flatMap((e) => frozenProblems(e, fill.ids, ctx)),
      ...lineupProblems(fill.ids, ctx),
    ];
    if (wrong.length) {
      refusal = `A lineup came back that cannot be used (${wrong.join(" ")}), so it is not offered.`;
      break;
    }
    made.push(fill);
  }

  if (made.length < count) {
    const all = [...others, ...made.map((m) => m.ids)];
    const none = refusal
      ? refusal
      : all.length + sameLists.length && search(droppable, 1, [], [])
        ? `No different lineup exists for ${spot}${held.length ? ` around the ${menWords(held.length)} started or locked` : ""}: every one that is left is already taken.`
        : `No legal lineup for ${spot}: ${refusal ?? lastWhy}`;
    if (!made.length) return fail(none);
    notes.push(`Only ${made.length} of the ${count} asked for: ${none}`);
  }
  notes.push(
    ...maxNotes(
      barred.filter((id) => !made.some((m) => m.ids.includes(id))),
      limits.of(spot),
      ctx,
    ),
  );
  if (unsure && made.some((m) => m.broke.length))
    notes.push("The search for a lineup that meets every rule ran out of steps, so one may exist.");
  notes.push(...new Set(made.map((m) => m.note).filter(Boolean)));
  const nowKey = menKey(before.filter((id) => id != null));
  const person = (id) => ({ dk_id: id, name: nameOf(id, ctx, entries) });
  const lineups = made
    .map((m) => {
      const rest = [...others, ...made.filter((o) => o !== m).map((o) => o.ids)];
      const differs = rest.length ? N - Math.max(...rest.map((l) => sharedMen(m.ids, l))) : null;
      return {
        score: m.score,
        lineup: m.ids,
        ...totalsOf(m.ids, ctx, runMode),
        proven: m.proven,
        ...(m.boost ? { boost: m.boost } : {}),
        moves: movesBetween(before, m.ids, ctx, entries),
        out: before.filter((id) => id != null && !m.ids.includes(id)).map(person),
        in: m.ids.filter((id) => !before.includes(id)).map(person),
        broke: m.broke,
        differs,
        uniqueWhy:
          differs != null && differs < s.minUnique
            ? `Differs from another lineup by ${menWords(differs)}, not your Min unique of ${s.minUnique}: ${held.length ? `${held.length} of its men are started or locked` : "none further from the others was found"}.`
            : null,
        current: menKey(m.ids) === nowKey,
      };
    })
    .sort((a, b) => a.broke.length - b.broke.length || b.score - a.score)
    .map(({ score: _score, ...l }) => l);
  return {
    spot,
    mode: runMode,
    seed,
    current: { lineup: before, ...totalsOf(before, ctx, runMode) },
    lineups,
    notes,
    error: null,
  };
}

/**
 * Puts one rolled lineup on its own name and on no other, even one holding the same eight men. args: { spot, lineup, proven?, locks?, excludes?, takeOut?, excluded?, noIds?,
 * excludedGames?, mode?, confirmOut?, slate, nowMs }. It is checked again as things stand now: started men in their slots, the games' tips, his excludes and locks
 * (pickProblem), a man gone from the board asked about first (assignLineup). The men taken out who left are marked out of this name, as a pick does. A rule the roll named
 * as broken does not stop it. { state, outcomes, error }; a refusal is a flagged outcome and changes nothing.
 */
export function applyRoll(state, args) {
  const {
    spot,
    lineup,
    proven = null,
    locks = [],
    excludes = [],
    takeOut = [],
    excluded = [],
    noIds = [],
    excludedGames = null,
    mode = null,
    confirmOut = false,
    slate,
    nowMs,
  } = args ?? {};
  const { ctx, error } = contextFor(state, slate, nowMs);
  if (error) return refused(state, error);
  if (!spotNames(state).includes(spot)) return refused(state, `No such spot: ${JSON.stringify(spot ?? null)}.`);
  if (!isIds(lineup) || lineup.length !== N || lineup.some((id) => !id))
    return refused(state, `A lineup is ${N} DraftKings ids in slot order.`);
  if (![locks, excludes, takeOut, noIds].every(isIds) || !excludedOk(excluded))
    return refused(state, "Men to lock, exclude or take out must be lists of DraftKings ids.");
  const gm = readGames(excludedGames, ctx);
  if (gm.error) return refused(state, gm.error);
  const why = pickProblem(state, spot, lineup, ctx, {
    excluded: excludedFor(excluded, spotModeOf(state, spot, mode)),
    noIds,
    games: gm.games,
    keep: locks,
    takeOut: [...excludes, ...takeOut],
  });
  if (why) return { state, outcomes: [flagged(state, spot, why, { amber: true })], error: null };
  const before = lineupOf(state, spot),
    r = assignLineup(state, { spot, lineup, proven, confirmOut, slate, nowMs });
  if (r.error || r.outcomes[0].status !== "changed") return r;
  const gone = takeOut.filter((id) => before.includes(id) && !lineup.includes(id));
  if (!gone.length) return r;
  const unusable = { ...r.state.unusable, [spot]: [...new Set([...unusableIn(r.state, spot), ...gone])] };
  return { ...r, state: { ...r.state, unusable } };
}

/** Why a picked lineup cannot go on spot t as Adam has set things, as a sentence, or null. A man frozen in t, or kept there, may stay. */
function pickProblem(state, t, lineup, ctx, { excluded, noIds = [], games, keep, takeOut = [] }) {
  const pins = spotPins(state, t, ctx),
    live = keep.filter((id) => !ctx.started.has(id) && !ctx.untimed.has(id));
  const free = lineup.filter((id) => !(id in pins) && !live.includes(id));
  const names = (ids) => ids.map((id) => nameOf(id, ctx)).join(", ");
  const why = [];
  const offGame = free.filter((id) => games.has(ctx.man(id)?.game));
  if (offGame.length) why.push(`${names(offGame)}: his game is excluded on this screen.`);
  const barred = free.filter((id) => excluded.includes(id) && !noIds.includes(id)); // a late swap NO man in a lineup he picks is used as he chose, no flag (Adam 6:16 and 6:19 PM 11-19)
  if (barred.length) why.push(`${names(barred)}: excluded on the board.`);
  const listed = free.filter((id) => takeOut.includes(id)); // review F2 11-19: the take-out list and a removal from this spot hold on a pick too
  if (listed.length) why.push(`${names(listed)}: on the take-out list.`);
  const outHere = free.filter((id) => !takeOut.includes(id) && unusableIn(state, t).includes(id));
  if (outHere.length) why.push(`${names(outHere)}: taken out of ${t} earlier.`);
  const missing = live.filter((id) => !lineup.includes(id));
  if (missing.length)
    why.push(`${names(missing)} ${missing.length === 1 ? "is" : "are"} locked in ${t} but not in this lineup.`);
  return why.length ? why.join(" ") : null;
}

/** The Min % asked for, read: { wants: [{ id, pct }] } or { error }. Refused in words: not a map of numbers 0 to 100, a man not on the slate,
 *  one also being taken out. A Min above his Max % is not refused: the plan is held to his Max, and the shortfall says so. */
function readAtLeast(atLeast, ctx, remove) {
  if (atLeast == null) return { wants: [] };
  if (typeof atLeast !== "object" || Array.isArray(atLeast))
    return { error: 'A Min % maps DraftKings ids to a percent, like { "1234": 40 }.' };
  const wants = [];
  for (const [id, pct] of Object.entries(atLeast)) {
    if (typeof pct !== "number" || !Number.isFinite(pct) || pct < 0 || pct > 100)
      return { error: `The Min % for ${id} must be a number from 0 to 100.` };
    if (!ctx.man(id)) return { error: `A Min % is set on ${id}, not on this slate.` };
    if (remove.includes(id))
      return { error: `${nameOf(id, ctx)} is being taken out and given a Min % at once; pick one.` };
    if (pct > 0) wants.push({ id, pct });
  }
  return { wants };
}

/** Each Min % man's line once the run is done: { dk_id, name, entries, target, total, short, why }. why says, in words, what kept him short. */
function minLines(state, plan, names, ctx, outcomes) {
  const weight = (s) => spotEntries(state, s).length,
    total = names.reduce((t, s) => t + weight(s), 0);
  return plan.plans.map((p) => {
    const entries = names.filter((s) => lineupOf(state, s).includes(p.id)).reduce((t, s) => t + weight(s), 0);
    const short = Math.max(0, p.target - entries);
    const failed = names.filter((s) => (plan.forced.get(s) ?? []).includes(p.id) && !lineupOf(state, s).includes(p.id));
    const whys = [
      ...(p.heldToMax != null ? [`held to his Max of ${p.heldToMax} entries`] : []),
      ...[...p.skipped].map(([why, spots]) => `${spots.join(", ")}: ${why}`),
      ...(failed.length
        ? [
            `${failed.join(", ")}: chosen for him, but ${
              outcomes
                .filter((o) => failed.includes(o.spot))
                .map((o) => o.reason)
                .filter(Boolean)[0] ?? "the re-fill did not hold him"
            }`,
          ]
        : []),
    ];
    const late = p.unplanned.length
      ? `Min % not planned for ${p.unplanned.length} ${p.unplanned.length === 1 ? "spot" : "spots"}: too many to weigh in time (${p.unplanned.join(", ")}).`
      : null;
    const said = short
      ? `${nameOf(p.id, ctx)} is in ${entries} of the ${p.target} entries asked for (${total} in scope), ${short} short. ${whys.join("; ")}.`
      : null;
    return {
      dk_id: p.id,
      name: nameOf(p.id, ctx),
      entries,
      target: p.target,
      total,
      short,
      why: [said, late].filter(Boolean).join(" ") || null,
    };
  });
}

/**
 * Re-optimize spots with no removal needed (Adam 11-18): every spot in scope keeps its frozen men and the men Adam locked (keep), and
 * re-fills every open slot on the newest projections, any slot a man's positions allow. args: { scope, remove?, atLeast?, keep?, slate,
 * nowMs, mode?, settings?, settingsByMode?, exposure?, excluded?, excludedGames?, confirmOut?, notes? }. excluded: one list, or { Cash, GPP }
 * with each spot honouring its own mode's (board-excludes.js; spotOptions and pickOption read it the same way). scope as the remove action's;
 * { type: "holding" } means every spot holding a man in remove. remove: men taken out in the same run (marked out of each spot it changed
 * that held them). atLeast: { dk_id: percent } of the entries in scope, placed in the spots where holding him costs the least projection
 * (min-pct.js), held to his Max % when one is set. A Min % man who is Out or gone asks first: every spot answers "confirm" and nothing
 * changes. onlyHolding (the remove action with a Min %): a spot re-fills only when it holds a man in remove, or when the Min % plan puts a
 * man there, and then says so. clock and planMs bound the Min % planning time (min-pct.js PLAN_MAX_MS). Returns { state, outcomes,
 * overMax, minResults, error }, outcomes shaped as the remove action's.
 */
export function reoptimizeSpots(state, args) {
  const {
    scope,
    remove = [],
    atLeast = null,
    keep = null,
    onlyHolding = false,
    slate,
    nowMs,
    mode = null,
    settings = null,
    settingsByMode = null,
    exposure = null,
    excluded = [],
    noIds = [],
    noHeld = [],
    excludedGames = null,
    confirmOut = false,
    notes: boardNotes = [],
    clock = () => performance.now(),
    planMs = PLAN_MAX_MS,
  } = args ?? {};
  const no = (error) => ({ ...refused(state, error), overMax: [], minResults: [] });
  if (settings != null && (typeof settings !== "object" || Array.isArray(settings)))
    return no("Settings must be an object.");
  if (settings && "exposure" in settings)
    return no("A Max % across the set goes in exposure, not in the optimizer settings.");
  if (!isIds(remove) || !excludedOk(excluded)) return no("Men to remove or exclude must be lists of DraftKings ids.");
  const { ctx, error } = contextFor(state, slate, nowMs);
  if (error) return no(error);
  let names;
  if (scope?.type === "holding") {
    names = spotNames(state).filter((s) => remove.some((id) => holds(state, s, id)));
    if (!names.length)
      return no(
        remove.length
          ? `No spot holds ${remove.map((id) => nameOf(id, ctx)).join(" or ")}, so nothing was done.`
          : "Choosing every spot holding a man needs the man.",
      );
  } else {
    const sc = readScope(state, scope);
    if (sc.error) return no(sc.error);
    names = sc.names;
  }
  const spotMode = (spot) => spotModeOf(state, spot, mode);
  const isGpp = (spot) => spotMode(spot) === "GPP";
  const exOf = (spot) => excludedFor(excluded, spotMode(spot)); // his excludes of this spot's mode only (board-excludes.js, Adam 11-20)
  const limits = readLimits(state, exposure, ctx, spotMode);
  if (limits.error) return no(limits.error);
  const gm = readGames(excludedGames, ctx);
  if (gm.error) return no(gm.error);
  const kept = readKeep(keep, names, remove, ctx, spotNames(state));
  if (kept.error) return no(kept.error);
  const min = readAtLeast(atLeast, ctx, remove);
  if (min.error) return no(min.error);
  // A late swap NO man he put in at least N% (noHeld) is held to it: his Max is the entries his Min asks for in scope (plus those outside
  // it that hold him), so neither the plan nor a re-fill puts him in more on its own (review F1 11-19).
  const inScope = names.reduce((t, s) => t + spotEntries(state, s).length, 0);
  for (const w of min.wants.filter((x) => noHeld.includes(x.id))) {
    const outside = spotNames(state)
      .filter((s) => !names.includes(s) && isGpp(s) && lineupOf(state, s).includes(w.id))
      .reduce((t, s) => t + spotEntries(state, s).length, 0);
    const cap = minEntries(w.pct, inScope) + outside;
    const gpp = limits.byMode.GPP;
    if (!gpp.maxOf.has(w.id) || gpp.maxOf.get(w.id) > cap) {
      gpp.maxOf.set(w.id, cap);
      gpp.pct.set(w.id, w.pct);
    }
  }
  const ask = confirmOut
    ? null
    : outAlert(
        min.wants.map((w) => w.id),
        ctx,
      );
  if (ask)
    return {
      state,
      outcomes: names.map((spot) => confirmFirst(state, spot, ask)),
      overMax: [],
      minResults: [],
      error: null,
    };
  // noHeld: late swap NO men Adam put in at least N% himself (screen-ops.js board): the plan may force them where his Min % needs them (a
  // forced man is locked, which wins over this set, actions.js fillArgs), but no re-fill adds them on its own (review F1 11-19).
  const outOf = (spot) => new Set([...unusableIn(state, spot), ...exOf(spot), ...remove, ...noHeld]);
  const fillOpts = (spot) => ({
    out: outOf(spot),
    keep: kept.of(spot),
    mode,
    settings,
    settingsByMode,
    games: gm.games,
  });
  const t0 = clock();
  const plan = planFor(state, ctx, {
    names,
    wants: min.wants,
    kept,
    gm,
    fillOpts,
    exOf,
    noIds,
    limits,
    outOfTime: () => clock() - t0 > planMs,
  });
  let s = state;
  const outcomes = [],
    taken = new Map();
  for (const [k, spot] of names.entries()) {
    const blocks = spotBlocks(s, spot, ctx);
    if (blocks.length) {
      outcomes.push(flagged(s, spot, blocks.join(" "), { amber: true }));
      continue;
    }
    const before = lineupOf(s, spot),
      entries = spotEntries(s, spot),
      forcedHere = plan.forced.get(spot) ?? [];
    const holdsOne = remove.some((id) => holds(s, spot, id));
    if (onlyHolding && !holdsOne && !forcedHere.length) {
      outcomes.push(
        moved(s, spot, before, before, ctx, {
          reason: `${spot} does not hold ${remove.map((id) => nameOf(id, ctx)).join(" or ")}.`,
        }),
      );
      continue;
    }
    const stuck = remove.filter(
      (id) =>
        before.includes(id) &&
        frozenWhy(
          id,
          ctx,
          entries.find((e) => e.uploaded.includes(id)),
        ),
    );
    const extra = [
      ...boardNotes,
      ...gm.notes,
      ...kept.notes,
      ...stuck.map(
        (id) =>
          `${nameOf(id, ctx, entries)} stays in ${spot}: ${frozenWhy(
            id,
            ctx,
            entries.find((e) => e.uploaded.includes(id)),
          )}.`,
      ),
    ];
    if (onlyHolding && !holdsOne)
      extra.push(
        ...forcedHere.map(
          (id) => `Changed to reach ${nameOf(id, ctx)}'s at-least ${min.wants.find((w) => w.id === id).pct}%.`,
        ),
      );
    const pending = names.slice(k + 1).filter((later) => !spotBlocks(s, later, ctx).length);
    const r = refill(s, spot, ctx, {
      ...fillOpts(spot),
      out: new Set([...unusableIn(s, spot), ...exOf(spot), ...remove, ...noHeld]),
      lock: plan.forced.get(spot) ?? [],
      limit: limits,
      overLimit: atLimit(limits, s, spot, pending, ctx, plan.forced),
      taken,
      extra,
    });
    outcomes.push(r.outcome);
    if (r.state) s = r.state;
    const gone =
      r.outcome.status === "changed"
        ? remove.filter((id) => before.includes(id) && !lineupOf(s, spot).includes(id))
        : [];
    if (gone.length) s = { ...s, unusable: { ...s.unusable, [spot]: [...new Set([...unusableIn(s, spot), ...gone])] } }; // only the spots this run changed
  }
  const over = overMax(limits, s, ctx);
  return {
    state: noteOverMax(s, outcomes, over),
    outcomes,
    overMax: over,
    minResults: minLines(s, plan, names, ctx, outcomes),
    error: null,
  };
}

/** The Min % plan for a run (min-pct.js), with this engine's searches and reasons. A spot's best fill is searched once per set of men held.
 *  A man with a Max % is planned within it, in entries, each mode's own: what it allows less that mode's entries outside the scope holding him now. */
function planFor(state, ctx, { names, wants, kept, gm, fillOpts, exOf, noIds = [], limits, outOfTime }) {
  if (!wants.length) return { forced: new Map(), plans: [] };
  const seen = new Map();
  const modeOf = (spot) => spotModeOf(state, spot, fillOpts(spot).mode ?? null);
  const best = (spot, lock) => {
    const key = `${spot}|${[...lock].sort().join(",")}`;
    if (!seen.has(key)) {
      const f = keptFill(state, spot, ctx, { ...fillOpts(spot), lock }, (a) =>
        runFill({ ...a, settings: { ...a.settings, count: 1 } }),
      );
      seen.set(
        key,
        f.fill.lineups
          ? {
              ids: f.fill.lineups[0].ids,
              score: f.fill.lineups[0].adjusted ?? fillScore(f.fill.lineups[0].ids, ctx, modeOf(spot)),
            }
          : { why: f.fill.why },
      ); // costed on the spot's own mode's figures; under his raises and cuts on the total the search chose the fill on, so a cut makes holding a man there dearer
    }
    return seen.get(key);
  };
  const whyNot = (id, spot) => {
    const gap = marksGap(ctx, modeOf(spot)) ?? fillOpts(spot).settingsByMode?.[modeOf(spot)]?.refuse ?? null; // the spot's mode's thumbs and stars (or saved logic rules) unreadable: the plan places nobody there
    if (gap) return gap.replace(/\.$/, "");
    const cannot = notAddableWhy(id, ctx);
    if (cannot) return cannot.replace(/^.*?cannot be added: /, "").replace(/\.$/, "");
    if (gm.games.has(ctx.man(id).game)) return "his game is excluded on this screen";
    if (noIds.includes(id)) return "on the late swap NO list"; // named as NO before the board's excludes it is merged into (screen-ops.js lateNoState)
    if (exOf(spot).includes(id)) return "excluded on the board"; // in this spot's mode
    if (unusableIn(state, spot).includes(id)) return "he was taken out of that spot earlier";
    if (!Number.isFinite(manFor(ctx, id, modeOf(spot))?.projection))
      return "he has no projection, so what holding him costs cannot be weighed";
    const blocks = spotBlocks(state, spot, ctx);
    return blocks.length ? `the spot cannot be changed: ${blocks.join(" ")}` : null;
  };
  // A kept man counts where he will surely stay: frozen there by an entry, or kept with his game not started (a started one is not held, keptFill).
  const sure = (id, spot) =>
    id in spotPins(state, spot, ctx) || (kept.of(spot).includes(id) && !ctx.started.has(id) && !ctx.untimed.has(id));
  const weight = (s) => spotEntries(state, s).length;
  const maxFor = (id) =>
    Object.values(limits.byMode)
      .filter((own) => own.maxOf.has(id))
      .map((own) => {
        const counts = (s) => limits.of(s) === own,
          most = own.maxOf.get(id);
        const outside = spotNames(state)
          .filter((s) => !names.includes(s) && counts(s) && lineupOf(state, s).includes(id))
          .reduce((t, s) => t + weight(s), 0);
        return { most: most - outside, allowed: own.mode === "Cash" ? `${most} Cash` : most, counts };
      });
  return planMinimum({
    names,
    weight,
    wants,
    total: names.reduce((t, s) => t + weight(s), 0),
    sure,
    whyNot,
    best,
    maxFor,
    outOfTime,
  });
}
