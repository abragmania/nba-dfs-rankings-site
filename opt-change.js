// A change to the kept optimizer settings, the one copy the page (opt-store.js) and the app (slate/opt-settings.js) both use (landmine 5, Adam
// 12-15; money review, fault 3). A set is { raw, teams, limits } as slate/opt-settings.js keeps it. A change holds only what he touched:
//   { raw: { field: text }, teams: { team or game: { min?, max? } }, limits: { dk_id: { min?, max? } }, rules: { key: rule or null } }
// Only the side of a limit that changed is in it, null taking that side off; an ownership rule is added under its ruleKey, or null takes it off.
// His logic rules (a set's `logic`, absent with none) are the one part sent whole: a change's `logic` list replaces the kept one.
// So two windows setting different sides of one man's limits, or adding different rules, never undo each other. Pure: no DOM, no storage.
import { ruleWords } from "./own-rules.js?v=41b61d2b30c6";
import { MAX_LOW_RULES } from "./settings-panel.js?v=41b61d2b30c6";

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
  // His logic rules (logic-rules.js) go whole: a change naming the list replaces it, an empty list clears it; a set holds none when there are none.
  const logic = change?.logic !== undefined ? change.logic : parts?.logic;
  if (Array.isArray(logic) && logic.length) out.logic = logic;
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
  const logic = b?.logic !== undefined ? b.logic : a?.logic; // the later list stands whole
  if (logic !== undefined) out.logic = logic;
  // ...laid on the list the first unsent edit started from: the app still holds that one, not the in-between list never sent
  const base = a?.logic !== undefined ? a.logicBase : b?.logicBase;
  if (logic !== undefined && base !== undefined) out.logicBase = base;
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
  // A list set again since one went stays to send, now laid on the list that went (the app took it) when one did, else on its own base still.
  if (change?.logic !== undefined && textOf(change.logic) !== textOf(sent?.logic)) {
    out.logic = change.logic;
    const base = sent?.logic !== undefined ? textOf(sent.logic) : change.logicBase;
    if (base !== undefined) out.logicBase = base;
  }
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

/** True when a change or a set holds anything; a change's logic list counts even when empty (it clears the kept list), and a set holds one only when it has rules. */
export const anyIn = (c) =>
  Array.isArray(c?.logic) || ["raw", "teams", "limits", "rules"].some((k) => Object.keys(c?.[k] ?? {}).length > 0);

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
  // His logic list goes whole, so it may only replace the list the edit started from: a change whose base is not the list kept now (another screen
  // saved one since, or it carries no base) would lay an older list over a newer one, and is refused.
  if (change?.logic !== undefined && change.logicBase !== textOf(parts?.logic ?? [])) out.push({ part: "logic" });
  return out;
}

/** `change` without what clashesOf found; a logic clash takes the list and its base out. */
export const withoutClashes = (change, clashes) => {
  const logicClash = clashes.some((c) => c.part === "logic");
  return Object.fromEntries(
    Object.entries(change)
      .filter(([part]) => !(logicClash && (part === "logic" || part === "logicBase")))
      .map(([part, of]) => [
        part,
        part === "logic" || part === "logicBase"
          ? of
          : keep(of, (k) => !clashes.some((c) => c.part === part && c.key === k)),
      ]),
  );
};

/** The sentence for a logic list refused because the rules changed on another screen (clashesOf), said in the Rules section and by the app. */
export const LOGIC_CLASH_WORDS =
  "Your rules were changed on another screen, so your rule change was not saved; the rules shown now are the saved ones. Make the change again if you still want it.";

/** One clash as a sentence; nameOf gives a man's name from his dk_id. */
export function clashWords(c, mode, nameOf = (id) => `player ${id}`) {
  if (c.part === "logic") return `Not saved in ${mode}: ${LOGIC_CLASH_WORDS}`;
  if (c.part === "rules")
    return `Not saved in ${mode}: the ownership rule "${ruleWords(c.rule)}" would be past the ${MAX_LOW_RULES} a build may have.`;
  const man = c.part === "limits",
    [min, max] = man ? ["Min %", "Max %"] : ["min", "max"],
    who = man ? nameOf(c.key) : c.key;
  return c.kind === "min"
    ? `Not saved in ${mode}: the ${min} of ${c.pair.min} on ${who} is above the ${max} of ${c.pair.max} already saved.`
    : `Not saved in ${mode}: the ${max} of ${c.pair.max} on ${who} is below the ${min} of ${c.pair.min} already saved.`;
}
