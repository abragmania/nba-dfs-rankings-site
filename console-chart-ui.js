// The depth chart's clicks and drags on the console page (console-chart.js draws it; Adam 11-17, "i can move guys to any position I want"): click a man to select him; the bar's arrows move him one place
// in his column, its picker gives him another position at the same depth, its B+ makes him Bench+ tonight (an engine role mark, console-moves.js setRole); drag a man by his handle within a column or into
// another one. Every move is one history step (Undo and Redo), runs the minutes again at once and is saved to the standing chart (console-moves.js depthMove); so is putting a moved man back (depthPutBack). On
// the public site the same moves stay in the visitor's own browser (site-src/my-minutes.js).
import { calc } from "./console-model.js?v=e20ab148afde";
import { chartModel, publishedMoves } from "./console-chart.js?v=e20ab148afde";
import { depthMove, depthPutBack, setRole } from "./console-moves.js?v=e20ab148afde";
import { addMove, moveAt, stepMove, posMove, withClaims, POSITIONS } from "./depth-cols.js?v=e20ab148afde";
import { pageChart, chartView } from "./console-tier.js?v=e20ab148afde";
import { anchorTop } from "./five-fit.js?v=e20ab148afde";
import { wholeMin } from "./board-util.js?v=e20ab148afde";
import { isNum } from "./is-num.js?v=e20ab148afde";

/** The team's chart now, a man's key and name in it, the move a man (key) carries, and standing(move), which makes a move to the top of a column stand at the top (five-fit.js anchorTop) and has it carry what it
 *  claims (depth-cols.js withClaims): { cm, keyOf(id), nameOf(id), moveOf(key), standing } or null. */
export function chartNow(c, team) {
  const T = c.model?.TEAMS[team],
    S = c.model?.ST[team];
  if (!T || !S) return null;
  const rows = calc(T, S, S.outs).rows,
    cm = chartModel(T, S, rows);
  if (!cm) return null;
  const on = { tier: T.tier, depth_moves: S.depth_moves, men: T.men },
    ids = rows.filter((r) => !r.out && r.role !== "oor" && T.tier.men[r.id]).map((r) => r.id),
    moves = S.depth_moves ?? T.tier.depth.moves ?? [],
    moveOf = (key) => moves.find((m) => m.key === key) ?? null;
  return {
    cm,
    moveOf,
    standing: (mv) => {
      if (!mv) return mv;
      // his new move joins every move he has saved, so it is anchored on all of them; what it claims is read off the chart he sees, before the anchor
      const kept = anchorTop(mv, chartView(on, pageChart(on, ids, null, { standing: true }), ids).view),
        after = pageChart({ ...on, depth_moves: addMove(moves, kept) }, null, null, { standing: true });
      const { over, under } = withClaims(mv, cm.view, {
        old: moveOf(mv.key),
        standing: after.cols[mv.pos],
        inPlace: claimsInPlace({ cm, moveOf }, mv.pos, cm.view[mv.pos].indexOf(mv.key)),
      });
      return { ...kept, over, under };
    },
    keyOf: (id) => T.tier.men[id]?.key ?? null,
    nameOf: (id) => T.byId[id]?.name ?? T.tier.men[id]?.name ?? id,
  };
}
const SHOW_INJ_KEY = "nbaboard.console.showinjured"; // the chart's "Show injured" switch, kept in this browser (Adam 3:35 PM 11-18); off by default; display only
/** Whether the switch is on: the page's live state, read once from this browser. */
export function showInjured(c) {
  if (c.G.showInj === undefined) {
    try {
      c.G.showInj = localStorage.getItem(SHOW_INJ_KEY) === "1";
    } catch (e) {
      console.warn(`Console: the Show injured switch could not be read (${e.message})`);
      c.G.showInj = false;
    }
  }
  return c.G.showInj === true;
}
const at = () => new Date().toISOString();

/** A click inside the chart: true when it was the chart's. */
export function chartClick(c, e) {
  const chip = e.target.closest?.("[data-dchip]"),
    btn = e.target.closest?.("button");
  if (btn?.dataset.dshowinj) {
    c.G.showInj = !showInjured(c);
    try {
      localStorage.setItem(SHOW_INJ_KEY, c.G.showInj ? "1" : "0");
    } catch (err) {
      console.warn(`Console: the Show injured switch could not be saved (${err.message})`);
    }
    c.render();
    return true;
  }
  if (btn?.dataset.dbp) {
    // the chart's B+ and the team table's B+ (console-depth.js manRow): one move, the card's role button's (console-moves.js setRole); no chart needed
    const { team, id } = btn.dataset,
      row = c.model?.TEAMS[team]
        ? calc(c.model.TEAMS[team], c.model.ST[team], c.model.ST[team].outs).rows.find((r) => r.id === id)
        : null;
    if (row && row.role !== "starter") setRole(c, team, id, row.role === "bench_plus" ? "bench" : "bench_plus");
    return true;
  }
  if (btn?.dataset.dback) {
    e.stopPropagation?.(); // the button sits in his chip, whose click opens his card (board.js)
    const { team, id } = btn.dataset,
      ch = chartNow(c, team),
      key = ch?.keyOf(id);
    if (key)
      depthPutBack(
        c,
        team,
        key,
        `${ch.nameOf(id)} put back`,
        publishedMoves(c.model.TEAMS[team])?.find((m) => m.key === key),
      );
    return true;
  }
  if (btn?.dataset.dstep) {
    const { team, id } = btn.dataset,
      ch = chartNow(c, team);
    if (!ch) return true;
    const key = ch.keyOf(id),
      mv = stepMove(ch.cm.view, key, Number(btn.dataset.dstep), at());
    if (mv)
      depthMove(
        c,
        team,
        ch.standing(mv),
        `${ch.nameOf(id)} ${btn.dataset.dstep === "-1" ? "up" : "down"} at ${mv.pos}`,
      );
    return true;
  }
  if (chip && !btn) {
    c.G.chartSel = c.G.chartSel === chip.dataset.dchip ? null : chip.dataset.dchip;
    c.render();
    return true;
  }
  return false;
}

/** The position picker changed: true when it was the chart's. */
export function chartChange(c, e) {
  const sel = e.target;
  if (!sel?.matches?.("select[data-dpos]")) return false;
  const { team, id } = sel.dataset,
    ch = chartNow(c, team);
  if (!ch || !POSITIONS.includes(sel.value)) return true;
  const key = ch.keyOf(id),
    mv =
      posMove(ch.cm.view, key, sel.value, at()) ??
      (ch.cm.posOf(id) ? null : moveAt(ch.cm.view, key, sel.value, ch.cm.view[sel.value].length, at()));
  if (mv) depthMove(c, team, ch.standing(mv), `${ch.nameOf(id)} to ${sel.value}`);
  return true;
}

/** Where a drop over `col` lands: the place before the first chip (not the dragged man) whose middle is below the pointer. */
function dropIndex(col, y, id) {
  const chips = [...col.querySelectorAll("[data-dchip]")].filter((x) => x.dataset.dchip !== id);
  const i = chips.findIndex((x) => {
    const r = x.getBoundingClientRect();
    return y < r.top + r.height / 2;
  });
  return { index: i < 0 ? chips.length : i, before: i < 0 ? null : chips[i] };
}
const LEAST_TRAVEL = 8; // pixels: a press that slides less than this was a click, not a drag
/** Whether a man dropped where he stood says something: the man right below him shows more minutes, and he is not yet over that man by his own move. ch: chartNow's; index: his place in the column, under 0 when he is not in it. Pure. */
export function claimsInPlace(ch, pos, index) {
  if (index < 0) return false;
  const [him, below] = ch.cm.cols.find((x) => x.pos === pos).men.slice(index, index + 2);
  return Boolean(
    below &&
    isNum(him.min) &&
    isNum(below.min) &&
    wholeMin(below.min) > wholeMin(him.min) &&
    !ch.moveOf(him.key)?.over?.includes(below.key),
  );
}
const clearMarks = (el) => {
  for (const x of el.querySelectorAll(".dropb, .drope, .dragging")) x.classList.remove("dropb", "drope", "dragging");
};

/** Drag and drop on the chart: wired once on the console's element. */
export function wireChartDrag(c, el) {
  el.addEventListener("dragstart", (e) => {
    const chip = e.target.closest?.("[data-dchip]");
    if (!chip) return;
    c.drag = { team: chip.dataset.team, id: chip.dataset.dchip, x: e.clientX, y: e.clientY };
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", chip.dataset.dchip);
    chip.classList.add("dragging");
  });
  el.addEventListener("dragover", (e) => {
    const col = e.target.closest?.("[data-dcol]");
    if (!c.drag || !col || !POSITIONS.includes(col.dataset.dcol)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    for (const x of el.querySelectorAll(".dropb, .drope")) x.classList.remove("dropb", "drope");
    const d = dropIndex(col, e.clientY, c.drag.id);
    (d.before ?? col).classList.add(d.before ? "dropb" : "drope");
  });
  el.addEventListener("drop", (e) => {
    const col = e.target.closest?.("[data-dcol]"),
      drag = c.drag;
    c.drag = null;
    clearMarks(el);
    if (!drag || !col || !POSITIONS.includes(col.dataset.dcol)) return;
    e.preventDefault();
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < LEAST_TRAVEL) return;
    const ch = chartNow(c, drag.team);
    if (!ch) return;
    const pos = col.dataset.dcol,
      key = ch.keyOf(drag.id),
      { index } = dropIndex(col, e.clientY, drag.id),
      mv = ch.standing(moveAt(ch.cm.view, key, pos, index, at()));
    const from = ch.cm.posOf(drag.id),
      inPlace = from === pos && ch.cm.view[pos].indexOf(key) === index;
    // dropped where he stood: nothing, but for a man the Problems line names, whom it settles there, and a man with fewer minutes than the one below him, whom it puts first
    if (inPlace && !ch.cm.unsure.some((u) => u.key === key) && !claimsInPlace(ch, pos, index)) return;
    c.G.chartSel = drag.id;
    depthMove(
      c,
      drag.team,
      mv,
      `${ch.nameOf(drag.id)} to ${pos}${from === pos ? "" : ` (from ${from ?? "no position"})`}, ${index === 0 ? "the top" : `${index + 1} deep`}`,
    );
  });
  el.addEventListener("dragend", () => {
    c.drag = null;
    clearMarks(el);
  });
}
