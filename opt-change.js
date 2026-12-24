// A change to the kept optimizer settings, the one copy the page (opt-store.js) and the app (slate/opt-settings.js) both use (landmine 5, Adam
// 12-15; money review, fault 3). A set is { raw, teams, limits } as slate/opt-settings.js keeps it. A change holds only what he touched:
//   { raw: { field: text }, teams: { team or game: { min?, max? } }, limits: { dk_id: { min?, max? } }, rules: { key: rule or null } }
// Only the side of a limit that changed is in it, null taking that side off; an ownership rule is added under its ruleKey, or null takes it off.
// So two windows setting different sides of one man's limits, or adding different rules, never undo each other. Pure: no DOM, no storage.
import { ruleWords } from "./own-rules.js";
import { MAX_LOW_RULES } from "./settings-panel.js";

const PAIRS = ["teams", "limits"];
const OFF = { min: null, max: null };
const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const keep = (o, ok) => Object.fromEntries(Object.entries(o ?? {}).filter(([k, v]) => ok(k, v)));

/** The same text for the same settings whatever order their keys came in. */
export const textOf = (v) =>
  Array.isArray(v)
    ? `[${v.map(textOf)}]`
    : plain(v)
      ? `{${Object.keys(v)
          .sort()
          .map((k) => `${JSON.stringify(k)}:${textOf(v[k])}`)}}`
      : JSON.stringify(v);

/** An ownership rule's name in a change: "min under 2 5". */
export const ruleKey = (r) => `${r.dir} ${r.side} ${r.count} ${r.pct}`;
export const isRuleKey = (k) => /^(min|max) (under|over) \d+ \d+(\.\d+)?$/.test(k);

/** A change laid on a set: each typed field replaced, each side of a limit set or taken off, each rule added or removed. */
export function layChange(parts, change) {
  const raw = { ...parts?.raw, ...change?.raw },
    rules = change?.rules ?? {},
    had = raw.lowRules ?? [];
  raw.lowRules = [
    ...had.filter((r) => rules[ruleKey(r)] !== null),
    ...Object.entries(rules)
      .filter(([k, r]) => r && !had.some((h) => ruleKey(h) === k))
      .map(([, r]) => r),
  ];
  if (!raw.lowRules.length) delete raw.lowRules;
  const out = { raw };
  for (const part of PAIRS) {
    const base = parts?.[part] ?? {},
      over = change?.[part] ?? {};
    out[part] = {};
    for (const k of new Set([...Object.keys(base), ...Object.keys(over)])) {
      const pair = keep({ ...base[k], ...(k in over ? (over[k] ?? OFF) : {}) }, (_, v) => v != null);
      if (Object.keys(pair).length) out[part][k] = pair;
    }
  }
  return out;
}

/** Two changes as one, the later over the earlier; a side taken off stays in it as null. */
export function joinChange(a, b) {
  const out = { raw: { ...a?.raw, ...b?.raw }, rules: { ...a?.rules, ...b?.rules } };
  for (const part of PAIRS) {
    out[part] = { ...a?.[part] };
    for (const [k, v] of Object.entries(b?.[part] ?? {}))
      out[part][k] = { ...(k in out[part] ? (out[part][k] ?? OFF) : {}), ...(v ?? OFF) };
  }
  return out;
}

/** `change` without what `sent` carried, unless it has changed again since. */
export function withoutSent(change, sent) {
  const left = (now, was) => keep(now, (k, v) => !(k in (was ?? {})) || textOf(was[k]) !== textOf(v));
  const out = { raw: left(change?.raw, sent?.raw), rules: left(change?.rules, sent?.rules) };
  for (const part of PAIRS)
    out[part] = keep(
      Object.fromEntries(
        Object.entries(change?.[part] ?? {}).map(([k, v]) => [
          k,
          left(v ?? OFF, k in (sent?.[part] ?? {}) ? (sent[part][k] ?? OFF) : {}),
        ]),
      ),
      (_, v) => Object.keys(v).length > 0,
    );
  return out;
}

/** True when a change or a set holds anything. */
export const anyIn = (c) => ["raw", "teams", "limits", "rules"].some((k) => Object.keys(c?.[k] ?? {}).length > 0);

/** What of `change` cannot stand on `parts`: a limit whose min would be above its max, and the ownership rules past the most the page holds:
 *  [{ part, key, kind, pair } or { part: "rules", key, rule }]; [] when all of it can. */
export function clashesOf(parts, change) {
  const laid = layChange(parts, change),
    out = [];
  for (const part of PAIRS)
    for (const key of Object.keys(change?.[part] ?? {})) {
      const pair = laid[part][key];
      if (pair?.min != null && pair.max != null && pair.min > pair.max)
        out.push({ part, key, kind: change[part][key]?.min != null ? "min" : "max", pair });
    }
  const over = (laid.raw.lowRules?.length ?? 0) - MAX_LOW_RULES,
    had = new Set((parts?.raw?.lowRules ?? []).map(ruleKey)),
    added = Object.entries(change?.rules ?? {}).filter(([k, r]) => r && !had.has(k));
  if (over > 0) for (const [key, rule] of added.slice(-over)) out.push({ part: "rules", key, rule });
  return out;
}

/** `change` without what clashesOf found. */
export const withoutClashes = (change, clashes) =>
  Object.fromEntries(
    Object.entries(change).map(([part, of]) => [
      part,
      keep(of, (k) => !clashes.some((c) => c.part === part && c.key === k)),
    ]),
  );

/** One clash as a sentence; nameOf gives a man's name from his dk_id. */
export function clashWords(c, mode, nameOf = (id) => `player ${id}`) {
  if (c.part === "rules")
    return `Not saved in ${mode}: the ownership rule "${ruleWords(c.rule)}" would be past the ${MAX_LOW_RULES} a build may have.`;
  const man = c.part === "limits",
    [min, max] = man ? ["Min %", "Max %"] : ["min", "max"],
    who = man ? nameOf(c.key) : c.key;
  return c.kind === "min"
    ? `Not saved in ${mode}: the ${min} of ${c.pair.min} on ${who} is above the ${max} of ${c.pair.max} already saved.`
    : `Not saved in ${mode}: the ${max} of ${c.pair.max} on ${who} is below the ${min} of ${c.pair.min} already saved.`;
}
