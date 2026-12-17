// The Console's edit moves after the pins and depth: the news, Out, role, starter and standing moves and the scenario, share and combo moves, moved out of console-moves.js.
import { keyOf, outsOf, usageStart, teamFor } from "./console-engine.js";
import { calc, hasPins, label, moveStamps, pinsOf, savedFor } from "./console-model.js";
import { FN } from "./console-cmd.js";
import { roleMove, ROLE_LABEL, swapStarterMove } from "./console-roles.js";
import { manAsLeft, stillAsLeft } from "./console-marks.js";
import { MARK_ROLES } from "./role-marks.js";
import { STEP, saveDirty, mutate, nameOf, setPin, clearFlip } from "./console-moves.js";

/** One lineup-news entry saved on its team (lineup-bar.js). Not a history step: undo and redo never touch the news record. */
export function setNews(c, t, key, entry) {
  const S = c.model.ST[t];
  (S.news ??= {})[key] = entry;
  saveDirty(c);
  c.render();
}
/** The undo X on a lineup-news note: what that entry moved goes back (an Out back in, a role it set off), and it is kept as undone so it never
 *  applies again. `ends` replaces how the entry is left: the server's reversal (server/slate/news-reverse.js) leaves it { state: "reversed", at, text }, so it can apply again. One history step. False when there is nothing applied under that key. */
export function undoNews(c, t, key, ends = { state: "undone" }) {
  const S = c.model.ST[t],
    e = S.news?.[key];
  if (!e || e.state !== "applied") return false;
  const base = histMark(c);
  const tonight = new Set(c.model.TEAMS[t].tonight ?? []);
  const asLeftBefore = new Set(
    Object.entries(S.news)
      .filter(
        ([k, en]) => k !== key && en.state === "applied" && en.men.some((m) => m.kind === "r") && stillAsLeft(S, en),
      )
      .map(([k]) => k),
  ); // the starts this undo can leave behind: one he has already taken off is his, and stays off
  c.inNewsUndo = true; // these moves are the undo's own, never his hand ending the entry
  try {
    for (const m of e.men) {
      const cur = c.model.ST[t]; // a move may put a new team object in place
      if (!manAsLeft(cur, m)) continue; // he is not as the news left him: what he is now is his own mark, and stays
      if (m.kind === "out" && !tonight.has(m.id)) {
        toggleOut(c, t, m.id);
        if (m.was !== undefined && setRole(c, t, m.id, m.was, { perNight: true }) === null) {
          const S2 = c.model.ST[t];
          mutate(c, `${t} ${nameOf(c, t, m.id)} role back`, () => {
            pinsOf(S2, keyOf(S2.outs)).r[m.id] = m.was;
          });
        } // the flip he had when the Out applied comes back on the scenario he lands on, whatever that scenario held
      } else if (m.kind === "out")
        mutate(c, `${t} ${nameOf(c, t, m.id)} news Out undone`, () => {
          cur.mine.out = cur.mine.out.filter((x) => x !== m.id);
        }); // Tonight has him Out too now (our feeds or his Minutes page): he stays Out, never "back in", for as long as Tonight has him; a history step, so Ctrl+Z then Ctrl+Y keeps it
      else if (m.kind === "r") clearFlip(c, t, m.id);
    }
  } finally {
    c.inNewsUndo = false;
  }
  setNews(c, t, key, { ...e, ...ends });
  // A confirmed start applied on the scenario he has left: its flips stayed there, so the entry is ended, and the proposal returns at the next read that still confirms it (autoPlan).
  const cur = c.model.ST[t];
  for (const k of asLeftBefore) {
    const en = cur.news[k];
    if (en?.state === "applied" && !stillAsLeft(cur, en))
      setNews(c, t, k, {
        ...en,
        state: "reversed",
        at: ends.at ?? new Date().toISOString(),
        text: `${en.text}; taken off when the Out came back`.slice(0, 600),
      });
  }
  foldHistory(c, base);
  return true;
}
/** The Out chip, O key and command box: out is the role menu's Out (the five-starter rule and his pins carried); back in, he leaves the
 *  out list on the role the rule gives him, the pins carried the same way. */
export function toggleOut(c, t, id) {
  const T = c.model.TEAMS[t],
    S = c.model.ST[t];
  if (!S.outs.includes(id)) return setRole(c, t, id, "out");
  const key = keyOf(S.outs),
    next = keyOf(S.outs.filter((x) => x !== id));
  mutate(c, `${t} ${nameOf(c, t, id)} back in${opensSaved(S, key, next) ? " (opened saved scenario)" : ""}`, () => {
    S.outs = S.outs.filter((x) => x !== id);
    carryPins(S, T, key, next, {});
  });
  return [];
}

/** Whether moving from `from` to `to` lands on a scenario that already holds pins of its own. */
const opensSaved = (S, from, to) => from !== to && hasPins(S.pins[to]);

/**
 * The work on show moves with a role change that moves the scenario. A target with no pins of its own takes the source's whole; a
 * target that has pins (a saved scenario, or Tonight with his typed numbers) keeps them and takes only this move's role changes
 * (`changes`: { id: role, or null to take a flip off }). A source holding typed pins is always kept; one with none that is neither saved,
 * on show from an earlier pull, Healthy nor Tonight is dropped.
 */
function carryPins(S, T, from, to, changes) {
  if (from === to) return;
  if (!hasPins(S.pins[to])) {
    S.pins[to] = structuredClone(pinsOf(S, from));
    moveStamps(S, from, to);
  } // the copied pins keep their stamps (typed-aside.js)
  else {
    const r = pinsOf(S, to).r;
    for (const [id, role] of Object.entries(changes))
      if (role === null) delete r[id];
      else r[id] = role;
  }
  // Typed numbers are never lost: a scenario left holding typed pins (minutes, usage, DK/min, projection) is kept, and shows only as a
  // "pins not on show" note. An unsaved scenario left with role flips alone, or nothing, is dropped.
  const typed = ["m", "u", "d", "p"].some((k) => Object.keys(S.pins[from]?.[k] ?? {}).length);
  if (!typed && from !== "" && from !== T.tonightKey && !S.saved.includes(from) && !(S.shown ?? []).includes(from))
    delete S.pins[from];
  if (S.pins[from] && !(S.left ??= []).includes(from)) S.left.push(from); // a copy he left by moving: dropCopies may drop it once it holds nothing different
}

/** What one role move changed in the flips: { id: new role, or null where a flip came off }. */
function flipChanges(before, after) {
  const out = {};
  for (const id of new Set([...Object.keys(before ?? {}), ...Object.keys(after)]))
    if ((before ?? {})[id] !== after[id]) out[id] = after[id] ?? null;
  return out;
}

/**
 * Flips a man's role (console-roles.js), the five-starter rule with it. Out moves him into the scenario's outs, any other role out of
 * them; his other pins, and everyone's, come along. Returns the men the rule moved as [{ id, from, to }], also kept on c.G.roleMoves for
 * the page to name; an unchanged role does nothing and returns null.
 */
export function setRole(c, t, id, role, { perNight = false } = {}) {
  // perNight: the lineup news's own role calls stay tonight's flips (it tracks and undoes them); his clicks write the standing mark
  const T = c.model.TEAMS[t],
    S = c.model.ST[t],
    key = keyOf(S.outs);
  const rows = calc(T, S, S.outs).rows,
    mine = rows.find((r) => r.id === id);
  if (!mine) return null;
  // Adam 10:25 AM 11-18: Starter, Bench+ or Bench on a man the engine knows is his standing mark (the chart file, saveRoles), which stands on later nights; Out and out of rotation stay tonight's
  // On the public site, which saves no standing mark, the buttons bring back only a man who is Out, on tonight's role, which his browser keeps (site-ro.js)
  const standing =
    !perNight &&
    !(c.readOnly && mine.out) &&
    S.role_marks !== undefined &&
    MARK_ROLES.includes(role) &&
    Boolean(T.tier?.men?.[id]?.key);
  if (mine.role === role) {
    // the review of 11-18: a click on the role he already has writes the mark, so he can freeze it (Bench on a man who may cross 20)
    if (!standing || S.role_marks[id] === role) return null;
    mutate(c, `${t} ${nameOf(c, t, id)} ${ROLE_LABEL[role]} (kept as your mark)`, () => standMark(S, id, role));
    return [];
  }
  const res = roleMove(
    moveTeam(T, S),
    S.outs,
    pinsOf(S, key).r,
    id,
    role,
    Object.fromEntries(rows.map((r) => [r.id, r.min])),
  );
  const also = res.moved.map((m) => `${nameOf(c, t, m.id)} to ${ROLE_LABEL[m.to]}`).join(", ");
  const flips = Object.fromEntries(Object.entries(res.flips).filter(([fid]) => T.byId[fid])); // a man no longer on the team keeps no flip
  const next = keyOf(res.outs),
    opened = opensSaved(S, key, next);
  mutate(
    c,
    `${t} ${nameOf(c, t, id)} ${ROLE_LABEL[role]}${also ? ` (${also})` : ""}${opened ? " (opened saved scenario)" : ""}`,
    () => {
      const changes = flipChanges(pinsOf(S, key).r, flips);
      S.outs = res.outs;
      if (next === key) pinsOf(S, next).r = flips;
      else if (opened) carryPins(S, T, key, next, changes);
      else {
        carryPins(S, T, key, next, changes);
        pinsOf(S, next).r = flips;
      }
      if (standing) standMark(S, id, role); // the standing mark, in place of tonight's flips on him in every scenario
      c.G.roleMoves = { team: t, moved: res.moved };
    },
  );
  return res.moved;
}
/** The team a role move reads (console-roles.js roleMove, swapStarterMove): his work's view of it (teamFor: the news, stamps and his page's marks with their times, so the move sees the calls in force as calc
 *  does), on the scenario on show. */
const moveTeam = (T, S) => ({ ...T, ...teamFor(T, S), scenario_key: keyOf(S.outs) });
/** Adam 7:28 PM 11-19 ("q2 newest"): the newest role call on a man wins. A standing mark is newer than every per-night flip on him, so it takes his `r` flip off in every scenario of the team (a saved one
 *  coming back no longer lays an older flip over it); a flip made after the mark stays and wins in its own scenario. Other men's flips are untouched. The stamps' times decide which call is newer
 *  (console-tier.js flipWins); this clearing keeps the files tidy.
 *  An out-of-rotation call (`oor`, console-tier.js tierFive) is kept: the mark says his tier, not whether he plays. */
function dropFlipsOf(S, id) {
  for (const p of Object.values(S.pins ?? {})) if (p?.r && Object.hasOwn(p.r, id) && p.r[id] !== "oor") delete p.r[id];
}
/** His standing mark on a man, in place of tonight's flips on him (dropFlipsOf); any mark but Starter, or none (role null), takes his pick of whom he replaces off: the pick lives with a Starter mark. */
function standMark(S, id, role) {
  const r = { ...S.role_marks };
  if (role) r[id] = role;
  else delete r[id];
  S.role_marks = r;
  if (role !== "starter" && S.role_picks?.[id] != null) {
    const p = { ...S.role_picks };
    delete p[id];
    S.role_picks = p;
  }
  if (role) dropFlipsOf(S, id);
}
/** His standing role mark on a man comes off (Adam 10:25 AM 11-18): the man goes back to the role the app gives him. False when he had none. */
export function clearStanding(c, t, id) {
  const S = c.model.ST[t];
  if (!S.role_marks || !Object.hasOwn(S.role_marks, id)) return false;
  mutate(c, `${t} ${nameOf(c, t, id)} role mark cleared`, () => standMark(S, id, null));
  return true;
}
/**
 * A starter in and a named man out, as one role move (the lineup news's start): `inId` becomes a Starter and `outId` (the man the news sources leave out of the
 * five) goes to the Bench. On a chart team exactly those two change; only a team with no chart has the five-starter rule, and when that would bench a different man
 * (the starter with the fewest minutes), that man's flip is put back as it was. One history step; Ctrl+Z takes it back. Returns the men moved, or null when nothing changed.
 */
export function swapStarter(c, t, inId, outId) {
  const T = c.model.TEAMS[t],
    S = c.model.ST[t],
    key = keyOf(S.outs);
  const rows = calc(T, S, S.outs).rows;
  const res = swapStarterMove(
    moveTeam(T, S),
    S.outs,
    pinsOf(S, key).r,
    inId,
    outId,
    Object.fromEntries(rows.map((r) => [r.id, r.min])),
  ); // the pure move (console-roles.js): through the chart where the team has one
  if (res === null) return null;
  if (res.backIn) {
    // He is Out here: back in on a non-starting role first (the scenario moves once), then the swap in the scenario he is back in, so both flips land there; one history step.
    const base = histMark(c),
      first = setRole(c, t, res.backIn.id, res.backIn.role, { perNight: true });
    if (first === null) return null;
    const second = swapStarter(c, t, inId, outId);
    foldHistory(c, base);
    return [...first, ...(second ?? [])];
  }
  if (res.call) return setRole(c, t, res.call.id, res.call.role, { perNight: true }); // the plain role move (the news's start: tonight only)
  const flips = Object.fromEntries(Object.entries(res.flips).filter(([fid]) => T.byId[fid]));
  mutate(c, `${t} ${nameOf(c, t, inId)} Starter (${nameOf(c, t, outId)} to Bench)`, () => {
    pinsOf(S, key).r = flips;
    c.G.roleMoves = { team: t, moved: res.moved };
  });
  return res.moved;
}
/** The history entry a move starts from; hold it across the move (foldHistory, console-card.js backOut). */
export const histMark = (c) => c.G.hist[c.G.hi];
/** Folds every history step after the entry `base` into one (the last), so a move made of several steps (scenario, roles) is undone with one Ctrl+Z. */
export function foldHistory(c, base) {
  const G = c.G,
    from = G.hist.indexOf(base); // found by the entry: an index goes stale when the 80-step cap drops the oldest
  if (from < 0 || G.hi - from < 2) return;
  G.hist.splice(from + 1, G.hi - from - 1);
  G.hi = from + 1;
}
export function setScenario(c, t, key) {
  mutate(c, `${t} scenario: ${label(c.model.TEAMS[t], key)}`, () => {
    c.model.ST[t].outs = outsOf(key);
  });
}
export function cycleScenario(c, dir) {
  const code = c.G.cur,
    T = c.model.TEAMS[code],
    S = c.model.ST[code],
    list = savedFor(T, S),
    i = list.indexOf(keyOf(S.outs)),
    n = list.length;
  setScenario(c, code, list[((i < 0 ? 0 : i + dir) + n) % n]);
}
export const firstPlaying = (c, code) =>
  (c.model.TEAMS[code].pl.find((p) => !c.model.ST[code].outs.includes(p.id)) ?? c.model.TEAMS[code].pl[0])?.id;
export function jumpTeam(c, code) {
  c.G.cur = code;
  c.G.view = "team";
  c.G.focus = { team: code, id: firstPlaying(c, code), k: "m" };
  c.G.editing = false;
  c.render();
}
export function stepTeam(c, dir) {
  const codes = Object.keys(c.model.TEAMS),
    i = codes.indexOf(c.G.cur),
    n = codes.length;
  jumpTeam(c, codes[(i + dir + n) % n]);
}
export function adjust(c, inp, dir, big) {
  const k = inp.dataset.k,
    v = parseFloat(inp.dataset.v);
  if (Number.isNaN(v) || inp.readOnly) return;
  setPin(c, inp.dataset.team, inp.dataset.i, k, v + dir * STEP[k][big ? 1 : 0]);
}
export function resetScenario(c) {
  const code = c.G.cur;
  mutate(c, `${code} scenario reset`, () => {
    delete c.model.ST[code].pins[keyOf(c.model.ST[code].outs)];
  });
}
export function setView(c, v) {
  c.G.view = v;
  if (v === "team" && c.G.focus) c.G.cur = c.G.focus.team;
  c.render();
}
export function saveScenario(c) {
  const code = c.G.cur,
    k = keyOf(c.model.ST[code].outs);
  if (!savedFor(c.model.TEAMS[code], c.model.ST[code]).includes(k))
    mutate(c, `${code} saved scenario ${label(c.model.TEAMS[code], k)}`, () => {
      c.model.ST[code].saved.push(k);
    });
}
export function removeScenario(c, key) {
  const code = c.G.cur;
  mutate(c, `${code} removed saved scenario`, () => {
    const S = c.model.ST[code];
    S.saved = S.saved.filter((k) => k !== key);
    S.shown = (S.shown ?? []).filter((k) => k !== key);
    delete S.pins[key];
  });
}
export function setShare(c, t, sitter, kind, to, pct) {
  mutate(c, `${t} ${nameOf(c, t, sitter)} hands ${pct}% ${FN[kind]} to ${nameOf(c, t, to)}`, () => {
    const h = (c.model.ST[t].handouts[sitter] ??= {});
    (h[kind] ??= {})[to] = pct;
  });
}
export function clearShare(c, t, sitter) {
  mutate(c, `${t} ${nameOf(c, t, sitter)} hand-out edits cleared`, () => {
    delete c.model.ST[t].handouts[sitter];
  });
}
/** The current figures of a scenario with two or more out, as its combination table: what each man gained or lost over Tonight, so the table gives the same minutes back. */
export function saveCombo(c, t, key) {
  const T = c.model.TEAMS[t],
    S = c.model.ST[t],
    rows = calc(T, S, outsOf(key)).rows,
    m = {};
  for (const r of rows) {
    if (r.out) continue;
    if (typeof r.min === "number" && typeof r.p.min === "number" && Math.abs(r.min - r.p.min) > 1e-9)
      m[r.id] = Math.round((r.min - r.p.min) * 1000) / 1000;
  }
  const u = comboUsageGains(T, rows);
  mutate(c, `${t} saved combination table`, () => {
    S.combos[key] = { m, u };
  });
}
export function clearCombo(c, t, key) {
  mutate(c, `${t} combination table cleared`, () => {
    delete c.model.ST[t].combos[key];
  });
}

/** A combination table's usage: each man's gain over his minutes-scaled start, a loss among them, so saving it moves nobody's rate. */
export function comboUsageGains(T, rows) {
  const tonight = new Set(T.tonight),
    u = {};
  for (const r of rows) {
    if (r.out || typeof r.usg !== "number") continue;
    const start = usageStart(
      T.men.find((p) => p.id === r.id),
      r.min,
      tonight.has(r.id),
    );
    if (typeof start === "number" && Math.abs(r.usg - start) > 1e-9) u[r.id] = Math.round((r.usg - start) * 1e6) / 1e6;
  }
  return u;
}
