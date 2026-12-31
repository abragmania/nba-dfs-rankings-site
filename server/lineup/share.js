// The build under rules counted over its lineups (Adam's yes of 11:45 PM 12-26): a shared rule, which holds in at least so many of them, and a limit on how many may hold n
// or more men of a set. Pure: optimize.js hands in its search. Who is owed where is one packing of the men owed lineups (Min %, exposure.js) and the rules owed
// lineups into the lineups left, so two rules no lineup can hold together get lineups of their own. A rule's lineups are spread through the build; a man
// is still held as late as he can be. A lineup that meets a rule with nobody asking counts for it. Every lineup is the best one left under what it is asked.
import { planHolds, limitMisses, stuckNote } from "./exposure.js?v=baa6ffde28a5";

const PLAN_STEPS = 2000; // packing steps on top of two for each lineup owed

/** How many of `count` lineups a share of pct percent asks: the nearest whole lineup, never under 1. */
export const shareCount = (count, pct) => Math.max(1, Math.round((count * pct) / 100));
/** The most of `count` lineups a limit of pct percent allows: rounded down. */
export const limitCount = (count, pct) => Math.floor((count * pct) / 100);

const lineupsWord = (n) => `${n} lineup${n === 1 ? "" : "s"}`;
const within = (part, whole) => part.every((x) => whole.includes(x));

/**
 * The batch. shares: the shared rules, in his order, each { x (its place in his list), want (the lineups asked), scores (it raises or cuts), scoresOnly (it has no limit, so
 * any lineup can carry it) }. expos: the limits, each { x, most, label }. limits, exposure, nameOf, stepsNote as in exposure.js buildLimited.
 * exists(men, out, on, shut) -> a lineup (its dk_ids) holding the men and the shared rules `on`, without the men in the Set `out` and under n for each limit in `shut`; false when
 * there is none, null when that could not be settled. search(men, out, built, on, shut) -> { ids or null, proven, best }: the best such lineup differing enough from each of `built`;
 * proven false ends the batch with no lineup, or at a step limit, and best is whether the lineup is proven the best one.
 * holds(rule, ids), reaches(limit, ids): what a lineup's men do. addLineup(ids, best, on) takes each lineup found.
 * A shared rule never ends the batch, even one asked of every lineup: what cannot hold it is made without it, his earlier rules first.
 * Returns { note (or null when all came back), noneSure (no lineup was made and the search showed that none exists) }.
 */
export function buildShared({
  count,
  exposure,
  limits,
  shares,
  expos,
  exists,
  search,
  holds,
  reaches,
  addLineup,
  nameOf,
  stepsNote,
}) {
  const tokenOf = (rule) => `rule ${rule.x}`; // a rule's name in the packing, beside the men's dk_ids
  const ruleAt = new Map(shares.map((rule) => [tokenOf(rule), rule]));
  const have = new Map(), // man -> his lineups
    got = new Map(shares.map((rule) => [rule, 0])),
    used = new Map(expos.map((e) => [e, 0])),
    give = new Map(shares.map((rule) => [rule, rule.want])), // the lineups still aimed at: under want once they cannot all be had
    built = [];
  const refusals = [], // what no lineup can hold, with who was out and which limits were shut: true for good, as both only grow and the lineups to differ from do too
    seen = [], // lineups known to exist, each a proof for whatever it holds
    unsettled = new Set();
  let out = new Set(),
    shut = [],
    menLoose = false, // too many men to pack: only those who can wait no longer are held
    sparing = true; // a packing must leave enough of whatever is allowed only so often (scarce)

  const refresh = () => {
    out = new Set([...limits].filter(([id, l]) => (have.get(id) ?? 0) >= l.maxC).map(([id]) => id));
    shut = expos.filter((e) => used.get(e) >= e.most);
  };
  const rulesOf = (ids) => ids.map((id) => ruleAt.get(id)).filter(Boolean);
  const menOf = (ids) => ids.filter((id) => !ruleAt.has(id));
  const core = (ids) => ids.filter((id) => !ruleAt.get(id)?.scoresOnly).sort();

  /** Whether one lineup can hold ids, with `also` ({ men, expos }) left out or shut besides. A look that ran out counts as yes: the search itself then says. */
  const fits = (ids, also = null) => {
    const need = core(ids);
    const noMen = also?.men.length ? new Set([...out, ...also.men]) : out,
      noMore = also?.expos.length ? [...new Set([...shut, ...also.expos])] : shut;
    if (need.some((id) => noMen.has(id))) return false;
    if (refusals.some((x) => within(x.need, need) && within([...x.out], [...noMen]) && within(x.shut, noMore)))
      return false;
    const rules = rulesOf(need),
      men = menOf(need);
    const proves = (ids8) =>
      within(men, ids8) &&
      !ids8.some((id) => noMen.has(id)) &&
      rules.every((rule) => holds(rule, ids8)) &&
      !noMore.some((e) => reaches(e, ids8));
    if (seen.some(proves)) return true;
    const key = JSON.stringify([need, [...noMen].sort(), noMore.map((e) => e.x).sort()]);
    if (unsettled.has(key)) return true;
    const found = exists(men, noMen, rules, noMore);
    if (found) seen.push(found);
    else if (found === null) unsettled.add(key);
    else refusals.push({ need, out: noMen, shut: noMore });
    return found !== false;
  };

  /** What is still allowed only so often: a man's Max % and each limit, with the lineups left to it. */
  const scarce = () => [
    ...[...limits]
      .filter(([id, l]) => l.maxC < count && !out.has(id))
      .map(([id, l]) => ({ left: l.maxC - (have.get(id) ?? 0), also: { men: [id], expos: [] } })),
    ...expos
      .filter((e) => !shut.includes(e))
      .map((e) => ({ left: e.most - used.get(e), also: { men: [], expos: [e] } })),
  ];
  /** How many of the packed lineups cannot do without one more of it. */
  const wanting = (bins, thing) => {
    const alike = new Map();
    for (const ids of bins) {
      const key = core(ids).join();
      if (key) alike.set(key, { ids, times: (alike.get(key)?.times ?? 0) + 1 });
    }
    let n = 0;
    for (const { ids, times } of alike.values()) if (!fits(ids, thing.also)) n += times;
    return n;
  };
  const accept = (bins) => {
    if (!sparing) return true;
    const full = bins.filter((ids) => ids.length).length;
    return scarce().every((thing) => full <= thing.left || wanting(bins, thing) <= thing.left);
  };
  const pack = (needs) =>
    planHolds(needs, count - built.length, (ids) => fits(ids), {
      accept,
      budget: PLAN_STEPS + 2 * needs.reduce((t, x) => t + x.need, 0),
    });
  const menOwed = () =>
    [...limits].map(([id, l]) => ({ id, need: l.minC - (have.get(id) ?? 0) })).filter((x) => x.need > 0);
  const rulesOwed = () =>
    shares.map((rule) => ({ id: tokenOf(rule), need: give.get(rule) - got.get(rule) })).filter((x) => x.need > 0);

  /** The packing of what is owed. When it does not all fit, the men come first, then his rules in his order, each given as many lineups as still fit. */
  const settle = () => {
    const men = menLoose ? [] : menOwed();
    const plan = pack([...men, ...rulesOwed()]);
    if (!plan.stuck) return plan;
    if (men.length) {
      const alone = pack(men);
      if (alone.stuck && !alone.gaveUp) {
        if (!sparing) return alone;
        // A Min % that a Max % or a limit leaves too few lineups for: the build goes as far as it can, as one with no rules does, and says what fell short.
        sparing = false;
        return settle();
      }
      menLoose = Boolean(alone.stuck);
    }
    const kept = menLoose ? [] : men;
    for (const rule of shares) {
      const id = tokenOf(rule);
      let low = 0,
        high = Math.max(0, Math.min(give.get(rule) - got.get(rule), count - built.length));
      while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        if (pack([...kept, { id, need: mid }]).stuck) high = mid - 1;
        else low = mid;
      }
      give.set(rule, got.get(rule) + low);
      if (low) kept.push({ id, need: low });
    }
    return pack(kept);
  };

  /** How far behind an even spread through the build the rule would be if lineup r + 1 were made without it. */
  const behind = (rule, r) =>
    Math.max(0, Math.floor((2 * (r + 1) * give.get(rule) + count) / (2 * count)) - got.get(rule));
  /** The packed lineup to make now: the one whose rules are most behind, then the one asking least. */
  const choose = (bins, r) => {
    const forced = menLoose
      ? menOwed()
          .filter((x) => x.need >= count - r)
          .map((x) => x.id)
      : [];
    const open = forced.length ? bins.map((ids) => [...ids, ...forced]).filter((ids) => fits(ids)) : [];
    let best = null;
    for (const ids of open.length ? open : bins) {
      const due = rulesOf(ids).reduce((t, rule) => t + behind(rule, r), 0);
      if (!best || due > best.due || (due === best.due && ids.length < best.ids.length)) best = { ids, due };
    }
    return best.ids;
  };

  const tally = (ids, on, by) => {
    for (const id of ids) have.set(id, (have.get(id) ?? 0) + by);
    // A rule that raises or cuts is in a lineup only when it scored it.
    for (const rule of shares)
      if (rule.scores ? on.includes(rule) : holds(rule, ids)) got.set(rule, got.get(rule) + by);
    for (const e of expos) if (reaches(e, ids)) used.set(e, used.get(e) + by);
    if (by > 0) built.push(ids);
    else built.pop();
    refresh();
  };

  const misses = () => limitMisses(exposure, count, built, nameOf);
  const atMost = () => {
    const full = shut.filter((e) => e.most > 0);
    return full.map((e) => `Rule ${e.label} is at the most it allows (${lineupsWord(e.most)}).`).join(" ");
  };
  const ended = (words, proven, missed = built.length ? misses() : "") => ({
    note: [words, missed, built.length ? atMost() : ""].filter(Boolean).join(" "),
    noneSure: !built.length && proven,
  });

  refresh();
  let next = null;
  for (let r = 0; r < count; r++) {
    let plan = next ?? settle();
    next = null;
    for (;;) {
      if (r === 0 && !fits([])) return ended("No lineup meets these settings.", false);
      if (plan.stuck)
        return ended(
          stuckNote(
            menOwed().map((x) => x.id),
            r,
            count,
            nameOf,
            misses(),
          ),
          false,
          "", // stuckNote holds them
        );
      const ids = choose(plan.bins, r),
        men = menOf(ids),
        on = rulesOf(ids);
      let found = search(men, out, built, on, shut);
      if (!found.ids) {
        const need = core(ids);
        if (!need.length)
          return ended(
            !found.proven
              ? stepsNote(r, false)
              : r === 0
                ? "No lineup meets these settings."
                : `Only ${r} of ${count} lineups could be built under these settings${limits.size ? " with these Min % and Max % limits" : ""}.`,
            found.proven,
          );
        // Too close to the lineups already made, or out of reach of the search: what it held is packed another way, or given up.
        refusals.push({ need, out, shut });
        plan = settle();
        continue;
      }
      seen.push(found.ids);
      tally(found.ids, on, 1);
      if (r + 1 < count) next = pack([...(menLoose ? [] : menOwed()), ...rulesOwed()]);
      if (next?.stuck) {
        // This lineup may have used up what a later one cannot do without: the best one that leaves it is taken instead, when there is one.
        tally(found.ids, on, -1);
        const rest = plan.bins.filter((bin) => bin !== ids);
        const spare = scarce().filter((thing) => wanting(rest, thing) >= thing.left);
        const also = { men: spare.flatMap((x) => x.also.men), expos: spare.flatMap((x) => x.also.expos) };
        if (spare.length && fits(ids, also)) {
          const second = search(men, new Set([...out, ...also.men]), built, on, [...shut, ...also.expos]);
          if (second.ids) found = second;
        }
        tally(found.ids, on, 1);
        next = null;
      }
      addLineup(found.ids, found.best, on);
      if (!found.proven) return ended(stepsNote(r, true), false);
      break;
    }
  }
  return { note: misses() || null, noneSure: false }; // a full build can still miss a Min % (menLoose)
}
