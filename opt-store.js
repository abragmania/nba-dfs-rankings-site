// The optimizer's typed settings, team and game limits and each man's Min % / Max %, kept by the app per slate and per mode (landmine 5, Adam
// 12-15; GET/POST /api/slate/<name>/opt-settings, server/slate/opt-settings.js), so every computer and the phone build the same. This browser's
// storage stays as an offline copy under the keys it always had. The app's copy wins over it, except over a change the app has not saved yet
// (nbaboard.opt.kept.<slate>, `change`). What a browser held before the app kept settings goes up once; when the app already has another set, the
// browser's is put aside under nbaboard.opt.aside.<mode>.<slate>, said once, never deleted. The public site gives no optApi: its visitors' settings
// stay in their own browsers.
import { inTime } from "./late-keep.js?v=82188ec268ff";
import { keepFocus } from "./board-util.js?v=82188ec268ff";
import {
  RAW_FIELDS,
  readRaw,
  saveRaw,
  readOverrides,
  overridesKey,
  readLogicStore,
  saveLogicStore,
} from "./settings-panel.js?v=82188ec268ff";
import { LIMIT_MODES as MODES, readLimits, saveLimits, probeJson, ABSENT } from "./row-limits.js?v=82188ec268ff";
import {
  anyIn,
  clashesOf,
  clashWords,
  joinChange,
  layChange,
  textOf,
  withoutClashes,
  withoutSent,
  LOGIC_CLASH_WORDS,
} from "./opt-change.js?v=82188ec268ff";
import { createUnsaved } from "./leave-saves.js?v=82188ec268ff";

const WAIT_MS = 10000; // the server can be busy with the engine: longer than the Late marks' wait (money review 12-15, fault 1)
const url = (slate) => `/api/slate/${encodeURIComponent(slate)}/opt-settings`;
const keptKey = (slate) => `nbaboard.opt.kept.${slate}`;
const sharedKey = (slate) => `nbaboard.opt.teams.${slate}`;
const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** One page's side of it. api: the page's api (null on the public site); tryStore: the page's storage guard; toast: where a failed save is said;
 *  nameOf: a man's name from his dk_id. reread(): asks the app again (set by optChanged and freshOpt). */
export const optSync = ({ api, tryStore, toast, nameOf }) => ({
  api,
  tryStore,
  toast,
  nameOf,
  mem: {},
  bad: {},
  said: {},
  rev: 0,
  flight: null,
  reread: null,
});

/** What a build or a re-optimize says when the app's copy could not be asked for (money review 12-15, fault 1). */
const uncheckedLine = (why) =>
  `The app's saved settings could not be checked (${why}); this used the ones on this screen.`;

/** What this browser knows of the app's copy: { mode: { at (the saved time it last saw, null: never), change (not saved yet), left (what a closing page sent of it: { at, change }, or null) } }. */
function kept(S, slate) {
  if (!S.mem[slate]) {
    const got = probeJson(S.tryStore, keptKey(slate)),
      was = got && got !== ABSENT && plain(got.value) ? got.value : {},
      leftOf = (l) => (plain(l) && typeof l.at === "string" && plain(l.change) ? l : null);
    S.mem[slate] = Object.fromEntries(
      MODES.map((m) => [
        m,
        {
          at: typeof was[m]?.at === "string" ? was[m].at : null,
          change: plain(was[m]?.change) ? was[m].change : {},
          left: leftOf(was[m]?.left),
        },
      ]),
    );
  }
  return S.mem[slate];
}
const keep = (S, slate) => S.tryStore(() => localStorage.setItem(keptKey(slate), JSON.stringify(S.mem[slate])));

/**
 * What goes when the page is closed or reloaded with changes the app has not saved (leave-saves.js, as the board's own lines): each mode's unsaved change, laid by the app on its set as it is then
 * (slate/opt-settings.js), for a mode whose copy this page has read and can be read. The change also stays in this browser, as before, and is marked `left` with the saved time it was sent on, so the
 * next read here tells whether the app has saved since (takeMode): it is then never sent again over what may be newer. A mode not read yet, or not readable, keeps its change for the next read only.
 */
function leavingOpt(S) {
  const out = [];
  for (const slate of Object.keys(S.mem)) {
    let marked = false;
    for (const mode of MODES) {
      const k = S.mem[slate][mode];
      if (!k.at || S.bad[`${slate}|${mode}`] || !anyIn(k.change)) continue;
      k.left = { at: k.at, change: structuredClone(k.change) };
      marked = true;
      out.push({ url: url(slate), body: { mode, change: k.change } });
    }
    if (marked) keep(S, slate);
  }
  return out;
}

/** The page's leave line, made at his first change; its one entry stands for every change in S.mem, which leavingOpt reads as the page goes. */
function onLeaveLine(S) {
  if (S.leaving) return;
  S.leaving = createUnsaved({
    api: (u, o) => S.api(u, o),
    what: "the optimizer settings",
    order: 3.5,
    requests: () => leavingOpt(S),
  }); // small: after the typed numbers, before the working lineup
  S.leaving.add({});
}

/** A change a closing page sent (k.left), judged at the next read here: when the app has saved since, it is not sent again (it landed, or a newer save of another window stands, which is said);
 *  when it has not, the change goes as any unsaved one. */
function judgeLeft(S, mode, k, got) {
  const { at, change } = k.left;
  k.left = null;
  if ((got?.saved_at ?? null) === at) return;
  const missing = textOf(layChange(got, change)) !== textOf(layChange(got, {}));
  k.change = withoutSent(k.change, change);
  if (missing)
    S.toast?.(
      `Your last ${mode} settings change, made as the page closed, is not in the app's saved settings, which have been saved since; the app's are used. Make it again if you still want it.`,
      "err",
    );
}

/** This browser's set for a mode, only what differs from a slate nobody has touched: { parts, broken (a stored Min % / Max % set that cannot be
 *  read: nothing is sent up over it, its builds already refuse) }. */
function inBrowser(S, slate, mode) {
  const { raw } = readRaw(S.tryStore, mode, slate),
    plainRaw = readRaw(() => ABSENT, mode, slate).raw,
    lim = readLimits(S.tryStore, slate, mode),
    teams = readOverrides(S.tryStore, slate, mode).overrides;
  const typed = Object.fromEntries(RAW_FIELDS.filter((f) => raw[f] !== plainRaw[f]).map((f) => [f, raw[f]]));
  if (raw.lowRules?.length) typed.lowRules = raw.lowRules;
  const clean = Object.fromEntries(Object.entries(teams).filter(([, o]) => o.min != null || o.max != null));
  const logic = readLogicStore(S.tryStore, slate, mode); // his logic rules: a list that cannot be read is never sent up over the app's (broken)
  return {
    parts: { raw: typed, teams: clean, limits: lim.limits, ...(logic.logic.length ? { logic: logic.logic } : {}) },
    broken: lim.damaged === true || Boolean(logic.unreadable),
  };
}

/** A set as the page holds it: every field, the unset ones at their defaults; logic, his rules, an empty list when he has none. */
const asPage = (mode, parts) => {
  const base = readRaw(() => ABSENT, mode).raw;
  return {
    raw: { ...base, ...parts.raw, d9: true },
    teams: parts.teams,
    limits: parts.limits,
    logic: parts.logic ?? [],
  };
};

function putAside(S, slate, mode, parts) {
  const key = `nbaboard.opt.aside.${mode}.${slate}`;
  return S.tryStore(() => {
    if (localStorage.getItem(key) == null) localStorage.setItem(key, JSON.stringify(parts));
    return true;
  });
}

const post = (S, slate, body) =>
  inTime(
    S.api(url(slate), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
    WAIT_MS,
  );
/** A save that failed is said once per reason, until one works. */
function failed(S, slate, mode, e) {
  const msg = `Your ${mode} settings are kept in this browser only: the app did not save them (${e.message}).`;
  if (S.said[`${slate}|${mode}`] !== msg) S.toast?.(msg, "err");
  S.said[`${slate}|${mode}`] = msg;
}

/** Sends one mode's part of it and notes the answer. True when the app has it (or already had a set, for a seed or a first). kind: "change";
 *  "whole", over a copy that cannot be read; or, while the app has none, "seed" (what this browser held) or "first" (the same with a change he has
 *  just made in it, so it is saved as his and not as a seed; money review 12-15, fault 2). */
async function sendOne(S, slate, mode, kind) {
  const k = kept(S, slate)[mode],
    sent = structuredClone(k.change),
    parts = kind === "change" ? sent : layChange(inBrowser(S, slate, mode).parts, sent);
  try {
    const out = await post(S, slate, { mode, [kind]: parts });
    S.rev++; // a read asked before this landed is out of date
    if (out.taken !== false) {
      k.change = withoutSent(k.change, sent);
      k.at = out[mode]?.saved_at ?? k.at;
      delete S.bad[`${slate}|${mode}`];
    }
    keep(S, slate);
    delete S.said[`${slate}|${mode}`];
    if (out.replaced_unreadable) S.toast?.(out.replaced_unreadable, "err"); // which file was damaged, where its copy is and which mode is now empty
    if (kind === "whole") S.reread?.(); // the block's line goes, and the other mode of the damaged file is judged again
    return true;
  } catch (e) {
    if (e.code === "OPT_SETTINGS_CLASH")
      S.reread?.(); // another window set the other side since: the read takes this one back and says why (takeMode)
    else failed(S, slate, mode, e);
    return false;
  }
}

/** Sends what the app has not saved, one call at a time; a change made meanwhile goes after it. A failure is said and waits for his next change or
 *  the next read: never sent again by itself. */
function flush(S, slate) {
  S.again = true;
  S.flight ??= (async () => {
    while (S.again) {
      S.again = false;
      for (const mode of MODES) {
        const k = kept(S, slate)[mode];
        if (S.bad[`${slate}|${mode}`] && anyIn(k.change)) await sendOne(S, slate, mode, "whole");
        else if (k.at && !k.left && anyIn(k.change)) await sendOne(S, slate, mode, "change"); // a change a closing page sent waits for the read that judges it (judgeLeft)
      }
    }
  })().finally(() => {
    S.flight = null;
    if (S.again) flush(S, slate); // changed in the moment this one was ending
  });
  return S.flight;
}

/**
 * Adam changed something in `mode`: change holds just that, the one side of a limit or the one ownership rule (opt-change.js). This browser's own
 * keys are already written by the caller. Noted as unsent, then sent; before the app's copy was ever read here, that read comes first (it sends the change).
 */
export function optChanged(X, mode, change) {
  const S = X.opt;
  if (!S?.api) return;
  const slate = X.ctx().name;
  if (!slate) return;
  const k = kept(S, slate)[mode];
  k.change = joinChange(k.change, change);
  S.reread = () => freshOpt(X);
  S.rev++;
  keep(S, slate);
  onLeaveLine(S);
  if ((k.at && !k.left) || S.bad[`${slate}|${mode}`]) flush(S, slate);
  else freshOpt(X);
}

/** One mode of the app's answer taken in: its set with this browser's unsent change on it, written to this browser; or null when the app has none
 *  or it cannot be read (this browser's stays). A mode emptied when the other one of a damaged file was saved (`replaced`) is one that cannot be
 *  read until it is saved or seeded (money review 12-15, fault 4). A change of his that cannot stand on what is saved now is taken back, said. */
function takeMode(S, slate, mode, got) {
  const k = kept(S, slate)[mode],
    id = `${slate}|${mode}`,
    lost = got?.unreadable ?? got?.replaced?.why;
  if (lost) {
    S.bad[id] = lost;
    return null;
  }
  delete S.bad[id];
  if (k.left) judgeLeft(S, mode, k, got);
  if (!got?.saved_at) return null;
  const clashes = clashesOf(got, k.change);
  for (const c of clashes) S.toast?.(clashWords(c, mode, S.nameOf), "err");
  if (clashes.length) k.change = withoutClashes(k.change, clashes);
  if (clashes.some((c) => c.part === "logic")) S.logicClash = { ...S.logicClash, [`${slate}|${mode}`]: true }; // said in the Rules section too (freshOpt)
  const set = layChange(got, k.change);
  if (!k.at) {
    const own = inBrowser(S, slate, mode).parts;
    if (anyIn(own) && textOf(own) !== textOf(set) && putAside(S, slate, mode, own))
      S.toast?.(`This browser's older ${mode} settings were put aside; the app's are used.`);
  }
  k.at = got.saved_at;
  const page = asPage(mode, set);
  saveRaw(S.tryStore, mode, page.raw, slate);
  S.tryStore(() => localStorage.setItem(overridesKey(slate, mode), JSON.stringify(page.teams)));
  saveLimits(S.tryStore, slate, page.limits, mode);
  saveLogicStore(S.tryStore, slate, mode, page.logic);
  return page;
}

/** Asks the app for both modes' settings, sends up what it lacks, and answers { sets: { mode: set } }; throws when the app does not answer. wait.over:
 *  nobody waits for this answer any more, so it changes nothing on the page. */
async function ask(S, slate, wait) {
  for (let go = 0; go < 3; go++) {
    if (S.flight) await S.flight;
    const rev = S.rev,
      doc = await S.api(url(slate));
    if (wait.over) return {};
    if (S.rev !== rev) continue; // he changed one, or a save landed, while this was on its way: asked again
    let up = false;
    for (const mode of MODES)
      if (doc?.[mode] && !doc[mode].unreadable && !doc[mode].saved_at) {
        const own = inBrowser(S, slate, mode);
        if (
          !anyIn(own.parts) ||
          own.broken ||
          !(await sendOne(S, slate, mode, anyIn(kept(S, slate)[mode].change) ? "first" : "seed"))
        )
          continue;
        up = true;
        if (doc[mode].replaced)
          S.toast?.(
            `The app's ${mode} settings were lost with that file; the ones in this browser were saved in their place.`,
          );
      }
    if (wait.over) return {};
    if (up) continue; // what went up is read back with the rest
    const sets = Object.fromEntries(MODES.map((m) => [m, takeMode(S, slate, m, doc?.[m])]).filter(([, s]) => s));
    keep(S, slate);
    flush(S, slate);
    return { sets };
  }
  throw new Error("the settings kept changing while they were read");
}

/** ask's answer, or { err } when there is none within WAIT_MS in all. */
async function askInTime(S, slate) {
  const wait = { over: false };
  try {
    return await inTime(ask(S, slate, wait), WAIT_MS);
  } catch (e) {
    wait.over = true;
    console.warn(`The app's optimizer settings could not be read: ${e.message}`);
    return { err: e.message };
  }
}

/**
 * The page's settings brought up to the app's: at a slate's opening, before a build, when the page comes back into view. Draws again only when
 * something differs. Returns { here (still on the slate it was asked for), moved: [modes whose settings changed here], unchecked (the app could
 * not be asked, so the settings on this screen stand: the sentence saying so, for whatever is made with them; else null) }.
 */
export async function freshOpt(X) {
  if (!X.opt?.api || !X.ctx().name) return { here: true, moved: [], unchecked: null };
  X.opt.reread = () => freshOpt(X);
  const { P } = X,
    slate = X.ctx().name,
    got = await askInTime(X.opt, slate);
  if (slate !== X.ctx().name) return { here: false, moved: [], unchecked: null };
  const moved = [],
    was = JSON.stringify(P.optBad ?? []);
  let told = false; // a refused rule change said under Rules needs a redraw even when the lists on show did not move
  P.optBad = MODES.filter((m) => X.opt.bad[`${slate}|${m}`]);
  for (const [m, set] of Object.entries(got.sets ?? {})) {
    const now = {
      raw: P.raw[m],
      teams: P.ovByMode[m] ?? {},
      limits: P.limByMode[m] ?? {},
      logic: P.logicByMode?.[m] ?? [],
    };
    for (const list of ["ovBad", "rawBad", "limBad", "limDamaged"]) P[list] = (P[list] ?? []).filter((x) => x !== m); // the app's copy stands in for one this browser could not read
    if (P.logicBad?.[m]) P.logicBad = Object.fromEntries(Object.entries(P.logicBad).filter(([k]) => k !== m));
    if (X.opt.logicClash?.[`${slate}|${m}`]) {
      delete X.opt.logicClash[`${slate}|${m}`];
      P.lgMsg = { mode: m, text: LOGIC_CLASH_WORDS }; // his rule change did not stand: the saved rules are shown and he is told why, under Rules
      told = true;
    }
    if (m === "GPP") P.rulesDropped = 0;
    if (textOf(now) === textOf(set)) continue;
    P.raw[m] = set.raw;
    P.ovByMode[m] = set.teams;
    P.limByMode[m] = set.limits;
    P.logicByMode = { ...P.logicByMode, [m]: set.logic };
    moved.push(m);
  }
  if (moved.length || told || was !== JSON.stringify(P.optBad)) {
    keepFocus(X.el, () => X.redraw());
    X.onWork();
  }
  return { here: true, moved, unchecked: got.err ? uncheckedLine(got.err) : null };
}

/** Why a build in `mode` must not start, or null: the app's copy of its settings is there but cannot be read, so what he set is unknown (fails
 *  closed, as a working lineup or a Min % that cannot be read). His next change of a setting saves this page's whole set over it. */
export const optRefusal = (P, mode) =>
  (P.optBad ?? []).includes(mode)
    ? `Your saved ${mode} settings could not be read, so nothing was built. Change any ${mode} setting to save the ones shown here, then build.`
    : null;

/** The one set of team limits older versions saved for both modes is retired: each mode with none of its own takes its value over, then it goes. */
export function retireShared(tryStore, slate) {
  const got = probeJson(tryStore, sharedKey(slate));
  if (!got || got === ABSENT || !plain(got.value)) return; // none, or one that cannot be read: left as it is, and said by the settings block
  tryStore(() => {
    for (const m of MODES)
      if (localStorage.getItem(overridesKey(slate, m)) == null)
        localStorage.setItem(overridesKey(slate, m), JSON.stringify(got.value));
    localStorage.removeItem(sharedKey(slate));
  });
}
