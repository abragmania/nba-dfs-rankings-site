// The player card's role and minutes block (Adam, 11-06): his role buttons, a minutes box and a DK points per minute box, writing the
// same console work as the console's own controls (console-card.js); the Min box writes his minutes for tonight's board exactly as the Player list's stepper does (boardMinutes, Adam 12:56 PM 12-23),
// so the board, the Cash ranks and GM Mode show it at once. Each other change goes to the board by itself, as the console's own changes do;
// a change the send would hold back is taken back and said. Typed numbers are his: never scaled, never refused (0 to the pin limits). roleBoxHtml is DOM-free; cardRoles wires it.
import { esc, figSourceWord } from "./board-util.js?v=c8ed8c278e9e";
import { stepHtml, stepMinutes, wholeText, rateStepHtml, stepRate } from "./min-step.js?v=c8ed8c278e9e";
import { ROLES, ROLE_LABEL, ROLE_SHORT } from "./console-roles.js?v=c8ed8c278e9e";
import { PIN_MAX } from "./override-limits.js?v=c8ed8c278e9e";
import { isNum, valuePer1k } from "./figures.js?v=c8ed8c278e9e";
import { basisText, medianFlag } from "./console-render.js?v=c8ed8c278e9e";
import { typedText } from "./console-model.js?v=c8ed8c278e9e";
import { adjShown } from "./console-engine.js?v=c8ed8c278e9e";
import { clearQueued, isPending, STUCK_MS } from "./instant-pins.js?v=c8ed8c278e9e";
import { pickLineHtml } from "./console-picks.js?v=c8ed8c278e9e";
import { boardFigures } from "./card-figures.js?v=c8ed8c278e9e";
import { FIG_COLS } from "./player-table.js?v=c8ed8c278e9e";

/**
 * His minutes for tonight's board, the one write the Player list's Min stepper makes (board-players.js stepRowMinutes: boardMarks.setPin, its undo chip: boardMarks.drop), for the card's Min box and the
 * Cash ranks' cards (Adam 12:56 PM and 3:01 PM 12-23). marks() -> the board's marks layer (board-marks.js), rows() -> the board's rows on show, his number on its way laid on (S.players).
 * set(id, v) resolves true once the console has his number; of(id) is the minutes the board shows him at, null with no row.
 */
export function boardMinutes(marks, rows) {
  return {
    set: (id, v) => marks().setPin(id, "m", v),
    drop: (id) => marks().drop(id, "m"),
    of: (id) => {
      const p = (rows() ?? []).find((x) => String(x?.dk_id) === String(id));
      return isNum(p?.minutes) ? p.minutes : null;
    },
  };
}

/**
 * What one Min box action writes, through `minutes` (boardMinutes). view: manView's answer; act: { step: -1 | 1 }, { typed: text } (empty clears) or { clear: true }. The step goes from the minutes the
 * board shows him at (as the Player list's stepper does), else the console's figure. Returns { n, done } (his number, the write's promise), { cleared, done }, { same } (his number is already that) or
 * { err } (words for a toast); nothing is written on same or err. last: the number this card last sent, so Enter then the box's change event is one write.
 */
export function cardMinutes(minutes, view, act, last = null) {
  const shown = minutes.of(view.id) ?? view.row.min;
  if (act.clear || (act.typed !== undefined && String(act.typed).trim() === "")) {
    if (!view.row.pinned.m && !view.row.pinned.a && !isPending(view.id)) return { same: true }; // a number still on its way is cleared too (boardMarks.drop cancels it)
    return { cleared: true, done: Promise.resolve(minutes.drop(view.id)) };
  }
  let n;
  if (act.step !== undefined) {
    n = stepMinutes(shown, act.step);
    if (n === null) return { err: "There is no minutes figure to step from; type his minutes." };
  } else {
    n = Number(String(act.typed).trim());
    if (!Number.isFinite(n) || n < 0) return { err: "Minutes must be a number from 0 up." };
    if (
      ((view.row.pinned.m || view.row.pinned.a) && isNum(shown) && Math.abs(shown - n) < 1e-9) ||
      (last && last.id === view.id && last.n === n)
    )
      return { same: true };
  }
  return { n, done: minutes.set(view.id, n) };
}

/**
 * The landed line once his number is no longer pending: "saved" only when the board now shows the number he sent (whole minutes), else no line at all, since a failed send or one that
 * passed STUCK_MS has said so in its own toast; "cleared" stays. landed: { id, word, then, n }; boardMin: the board's minutes for him now, null with no row. Pure.
 */
export function landedNow(landed, boardMin) {
  if (landed?.word !== "going") return landed;
  if (landed.then !== "saved") return { ...landed, word: landed.then };
  return isNum(boardMin) && isNum(landed.n) && Math.round(boardMin) === Math.round(landed.n)
    ? { ...landed, word: "saved" }
    : null;
}

/** How long the card waits for his minutes to land before it draws what the board has (the board's own layer gives up at STUCK_MS and says so, unless a send is still under way or waiting). */
const WATCH_MS = STUCK_MS + 2000;

/** The card writes his number straight to the console: the board's own number for him of that kind not yet sent is older and is dropped first,
 *  and one being written now lands before the card's (instant-pins.js clearQueued), so the card's is the last word. */
const afterBoard = (id, k, fn) => {
  const going = clearQueued(id, k);
  return going ? going.then(fn) : fn();
};

const f1 = (v) => v.toFixed(1); // the Player list's and the Ours row's own rounding, so 34.65 reads the same in all three
const MISS = "—";

/**
 * The DK/min his box shows and steps from: the number he typed when he typed one (his, never reworked), else the board's own DK/min (its projection over its minutes, the Ours row's), else the
 * console's. r: the console's row for him; board: his board row or null. Pure.
 */
export function rateShown(r, board) {
  if (r.pinned?.d || !board) return r.rate;
  const own = boardFigures(board).rate;
  return isNum(own) ? own : r.rate;
}

/**
 * The four figures the eye goes to beside the Min and DK/min boxes: the projection, his value as a multiple (projection per $1,000, figures.js valuePer1k), his floor and his Comb%.
 * man: the header's man or the console's (his salary works the value). value: the board's value for him (card-figures.js boardFigures, the Ours row's) when the card has his board row, else left out and
 * worked from the console's projection. board: his row as the Player list draws it (his floor, floor_why, proj_own and our_own_note are the list's own figures, in the mode on show); null with none.
 */
export function figGroup(r, proj, man, value, board = null) {
  const sal = Number.isInteger(man?.salary) && man.salary > 0 ? man.salary : null;
  const val = r.out
    ? null
    : value !== undefined
      ? isNum(value)
        ? value
        : null
      : valuePer1k(isNum(r.proj) ? r.proj : null, sal);
  const pin = r.pinned.m || r.pinned.a || r.pinned.d || r.pinned.r ? " pin" : "";
  // a missing figure is the board's dash with its reason in the hover, never zero
  const fig = (cls, label, text, title) =>
    `<span class="cfg ${cls}${pin && cls === "cfg-p" ? pin : ""}"${title ? ` title="${esc(title)}"` : ""}><i>${label}</i><b${text === MISS ? ' class="miss"' : ""}>${esc(text)}</b></span>`;
  const off =
    man?.dk_id === null || board?.dk_id === null ? "he is on the Out list, not in this slate's player pool" : null;
  const floor = isNum(board?.floor) ? board.floor.toFixed(1) : MISS;
  const own = isNum(board?.proj_own) ? `${board.proj_own.toFixed(1)}%` : MISS;
  const ownWhy =
    own === MISS
      ? (off ?? board?.our_own_note ?? FIG_COLS.proj_own.title)
      : board.ovr?.proj_own != null
        ? "Comb%: your number"
        : (board.our_own_note ?? "Comb%: projected ownership, the average of AB% and TG%");
  return (
    `<span class="crf">${fig("cfg-p", "Proj", proj, proj === MISS ? (off ?? board?.proj_note ?? "no projection in this pull") : `Projection = minutes × DK per minute. Minutes come from: ${basisText(r)}`)}` +
    fig(
      "cfg-v",
      "Value",
      val === null ? MISS : `${val.toFixed(2)}x`,
      val !== null
        ? "Projection per $1,000 of salary"
        : r.out
          ? "he is Out, so no value"
          : (off ?? "no projection or salary, so no value"),
    ) +
    fig(
      "cfg-v cfg-fl",
      "Floor",
      floor,
      floor === MISS ? (off ?? (board?.floor_why || FIG_COLS.floor.title)) : board.floor_why,
    ) +
    fig("cfg-v cfg-own", "Comb%", own, ownWhy) +
    `</span>`
  );
}

/** The line under the boxes about his Min box write: on its way while the board's number for him is pending, then that it has landed; null for another man or none. Pure but for the pending set. */
export function landedText(v, landed) {
  if (!landed || !v || landed.id !== String(v.id)) return null;
  if (landed.word === "going" || isPending(v.id)) return "Your minutes are on their way to the board…";
  return landed.word === "cleared"
    ? "Cleared: the board is back on its own minutes."
    : "Saved: the board has your minutes.";
}

/** The block for one man. v: manView's answer, or null when he is on no team of the console; state: { loading, error, said, notes, refusal, busy, boardMin (the minutes the board shows him at,
 *  his number on its way included), landed ({ id, word }: his minutes are on the board) }. */
export function roleBoxHtml(v, state = {}) {
  const head = ""; // the control strip (Adam 4:02 PM 12-10) has no heading: the buttons and boxes are self-explanatory, their explanations are hovers
  if (state.loading) return `${head}<div class="cardmsg">Loading the console…</div>`;
  if (state.error)
    return `${head}<div class="cardmsg err">The console could not load, so his role and minutes cannot be set here: ${esc(state.error)}</div>`;
  if (!v) return `${head}<div class="cardmsg">He is on no team of this slate's console.</div>`;
  const r = v.row,
    p = v.man;
  const tip = (title) => ` title="${esc(title)}"`; // every control stays live, on a started team (Adam 7:08 PM 12-17) and on the public site too
  const seg = `<span class="seg">${ROLES.map((k) => `<button type="button" class="rs${r.role === k ? ` on ${k}${r.pinned.r || (k === "out" && r.out) ? " set" : ""}` : ""}" data-crole-set="${k}"${tip(ROLE_LABEL[k])}>${ROLE_SHORT[k]}</button>`).join("")}</span>`;
  const boxOf = (k, val, text) => {
    const pinned = !r.out && (r.pinned[k] || (k === "m" && r.pinned.a));
    const minTitle = `Minutes, 0 to ${PIN_MAX.m}: what you type is kept as your adjustment on the model's figure, which then moves with the model. Empty clears it.`;
    const input = `<input data-crk="${k}" inputmode="decimal" autocomplete="off" value="${r.out ? "OUT" : isNum(val) ? text(val) : ""}" placeholder="${MISS}"${r.out ? " readonly" : ""} title="${esc(k === "m" ? minTitle : `DK points per minute, 0 to ${PIN_MAX.d}: typed numbers are kept as typed. Empty clears it.`)}">`;
    const adj =
      k === "m" && !r.out && r.pinned.a
        ? `<i class="madj" title="${esc(`Your adjustment on the model's ${isNum(r.min_model) ? wholeText(r.min_model) : "figure"}`)}">${esc(adjShown(r.min_model, r.adj))}</i>`
        : ""; // Adam 6:23 PM 12-23
    return `<span class="crb${pinned ? " pin" : ""}"><span class="crl">${k === "m" ? "Min" : "DK/min"}</span>${k === "m" ? stepHtml(input, v.id, v.team, r.out || !isNum(val)) : rateStepHtml(input, r.out || !isNum(val))}${adj}${pinned ? `<button type="button" class="x" data-crx="${k}"${tip(k === "m" ? "Clear your adjustment: back on the model's minutes" : "Clear what you typed")}>clear</button>` : ""}</span>`;
  };
  const minShown = isNum(state.boardMin) ? state.boardMin : r.min; // the board's minutes, the figure his Min box writes (boardMinutes)
  const b = state.board; // the header's own figures, so a console figure that differs says so
  const own = b ? boardFigures(b) : null; // the board's projection, value and DK/min, the ones the Ours row and the Player list show
  const proj = r.out ? "0.0" : own ? (isNum(own.proj) ? f1(own.proj) : MISS) : isNum(r.proj) ? f1(r.proj) : MISS;
  const moves = v.moves.length
    ? `<div class="crm">To keep five starters: ${v.moves.map((m) => `${esc(m.name)} ${esc(ROLE_LABEL[m.from])} to ${esc(ROLE_LABEL[m.to])}`).join(", ")}. Ctrl+Z in the console undoes it.</div>`
    : "";
  const err = v.saveErr ? `<div class="cardmsg err">${esc(v.saveErr)}</div>` : "";
  const refusal = state.refusal ? `<div class="cardmsg err">Not sent: ${esc(state.refusal)}</div>` : "";
  const notes = state.notes?.length
    ? `<ul class="crn">${state.notes.map((n) => `<li><b>${esc(n.team)}</b> ${esc(n.text)}</li>`).join("")}</ul>`
    : "";
  const word = b ? figSourceWord(b, "min") : "";
  const differs =
    b && isNum(b.minutes) && isNum(r.min) && !r.out && !isPending(v.id) && wholeText(b.minutes) !== wholeText(r.min); // minutes show whole (Adam 5:49 PM 12-14), so two figures that read the same are not "different"; not while his number is on its way
  const differ = differs
    ? `<div class="crs">The console's scenario has ${wholeText(r.min)} min (${esc(basisText(r))} minutes); the board above uses ${word ? `${esc(word)}: ` : ""}${wholeText(b.minutes)}.</div>`
    : "";
  return (
    // Two panels (Adam 12-22): what he sets, and what he gets for it; the card's information line joins the second (card-stats.css)
    `${head}<div class="cset"><span class="chd">You set</span><div class="csegr">${seg}<span class="crname ${r.out ? "out" : esc(r.role ?? "")}">${esc(r.out ? ROLE_LABEL.out : (ROLE_LABEL[r.role] ?? ""))}</span></div><div class="cbx">${boxOf("m", minShown, wholeText)}${boxOf("d", rateShown(r, b), (x) => x.toFixed(2))}</div></div>` +
    `<div class="cget"><span class="chd">You get</span>${figGroup(r, proj, b ?? p, own ? own.value : undefined, b)}${medianFlag(r)}</div>${pickLineHtml(v.team, v.id, v.pick, { attr: "data-crpick", label: "His Starter mark replaces" })}` +
    `${differ}${moves}${err}` +
    `<div class="crr"><span class="crsaid">${state.busy ? "Sending to the board…" : esc(landedText(v, state.landed) ?? state.said ?? "")}</span></div>${refusal}${notes}`
  );
}

/** What one send from the card made, in words: the teams, then the counts. */
export function sentText(out) {
  if (out.kept) return out.kept; // the moving numbers held it back: kept, and when it goes again (console-applybox.js)
  if (!out.changed && !out.min_changed) return "Nothing to send: the board already has it.";
  return `Sent ${out.teams.join(", ")}: ${out.changed} projection${out.changed === 1 ? "" : "s"}, ${out.min_changed} minutes.`;
}

/**
 * The card's hook: fill(p, slot) draws the block into the card's slot and wires it. deps: { api() -> the console's card calls,
 * slate() -> the slate on show, toast(msg, kind), minutes (boardMinutes: the Min box writes his minutes for tonight's board, as the Player list's stepper does) }.
 * Each change redraws the block from the console's work.
 */
export function cardRoles({ api, slate, toast, minutes }) {
  let said = "",
    notes = [],
    refusal = "",
    landed = null; // { id, word: "going" | "saved" | "cleared" }: his last Min box write, for the line under the boxes (landedText)
  return function fill(p, slot) {
    if (!slot) return;
    const who = { id: p.dk_id, name: p.name, team: p.team };
    let watching = false;
    const draw = async (state = {}) => {
      try {
        const v = await api().manView(slate(), who);
        if (slot.isConnected) {
          const a = document.activeElement,
            at =
              a && slot.contains(a) && a.matches("[data-crk]")
                ? { k: a.dataset.crk, typed: typedText(a), s: a.selectionStart, e: a.selectionEnd }
                : null; // the box he is typing in
          const boardMin = v ? minutes.of(v.id) : null;
          if (v && landed?.word === "going" && landed.id === String(v.id) && boardMin !== null && !isPending(v.id))
            landed = landedNow(landed, boardMin); // it landed while another draw of the card was watching
          slot.innerHTML = roleBoxHtml(v, { said, notes, refusal, board: p, boardMin, landed, ...state });
          if (v && isPending(v.id)) watch(); // drawn pending: drawn again once the board has his number
          const el = at && slot.querySelector(`[data-crk="${at.k}"]`);
          if (el && !el.readOnly) {
            el.focus({ preventScroll: true });
            if (at.typed !== null) {
              el.value = at.typed;
              el.setSelectionRange(at.s ?? at.typed.length, at.e ?? at.typed.length);
            }
          }
        }
        return v;
      } catch (e) {
        if (slot.isConnected) slot.innerHTML = roleBoxHtml(null, { error: e.message });
        return null;
      }
    };
    let last = null; // the last number committed from this card, so a second event for it is not a second history step
    const fresh = () => {
      said = "";
      notes = [];
      refusal = "";
      landed = null;
    };
    slot.innerHTML = roleBoxHtml(null, { loading: true });
    let view = null;
    draw().then((v) => {
      view = v;
    });
    const redraw = async () => {
      view = await draw();
    };
    /** While the board's number for him is pending (instant-pins.js), a look every quarter second; once it has landed the block is drawn again, his figure in its normal look and the line saying so. */
    function watch() {
      if (watching) return;
      watching = true;
      const from = Date.now();
      const look = () => {
        if (!slot.isConnected) {
          watching = false;
          return;
        }
        if (isPending(view?.id ?? who.id) && Date.now() - from < WATCH_MS) {
          setTimeout(look, 250);
          return;
        }
        watching = false;
        if (landed?.word === "going") landed = landedNow(landed, minutes.of(landed.id));
        redraw();
      };
      setTimeout(look, 250);
    }
    /** A Min box action (cardMinutes): his minutes for tonight's board, the Player list stepper's write. The board, the Cash ranks and GM Mode show it at once; the box shows it pending until it lands. */
    const writeMinutes = async (act) => {
      if (!view) return;
      const w = cardMinutes(minutes, view, act, last?.k === "m" ? last : null);
      if (w.err) {
        toast(w.err, "err");
        return redraw();
      }
      if (w.same) return;
      fresh();
      const id = String(view.id);
      last = w.n !== undefined ? { id: view.id, k: "m", n: w.n } : null;
      landed = { id, word: "going", then: w.cleared ? "cleared" : "saved", n: w.n ?? null };
      redraw(); // his number in the box at once, in the pending look
      const kept = await w.done;
      if (kept === false) {
        landed = null; // the board's layer said why in a toast
        last = null; // refused, so the same number typed again is tried again
        return redraw();
      }
      if (isPending(id)) return watch();
      await api().idle?.(); // no row on the board to show it pending: landed once the console's send has gone
      if (landed?.id === id) landed = landedNow(landed, minutes.of(id));
      return redraw();
    };
    /** The card's change goes to the board by itself, checked and sent in one step (console-card.js applyNow). A refusal takes the card's moves back and says why; nothing is sent. */
    const send = async () => {
      if (!view) return;
      view = (await draw({ busy: true })) ?? view; // the next press steps from the number shown, not the one before the send
      try {
        const out = await api().applyNow(view.team);
        said = sentText(out);
        notes = out.notes;
      } catch (err) {
        refusal = err.message;
        notes = (err.notes ?? []).filter((n) => n.team !== view.team || n.note_only);
        toast(`Not sent: ${err.message}`, "err");
      }
      return redraw();
    };
    slot.addEventListener("click", async (e) => {
      if (!view) return;
      const set = e.target.closest("[data-crole-set]"),
        clear = e.target.closest("[data-crx]"),
        step = e.target.closest("[data-mstep]"),
        dstep = e.target.closest("[data-dstep]"),
        pick = e.target.closest("[data-crpick]");
      if (pick && !pick.disabled) {
        fresh();
        last = null;
        api().setPick(view.team, view.id, pick.dataset.crpick || null);
        return send();
      } // whom his Starter mark replaces (console-picks.js)
      if (step && !step.disabled) return writeMinutes({ step: Number(step.dataset.mstep) });
      if (dstep && !dstep.disabled) {
        const n = stepRate(rateShown(view.row, p), Number(dstep.dataset.dstep)); // from the number in the box
        if (n === null) return toast("There is no DK/min figure to step from; type his DK/min.", "err");
        fresh();
        last = { id: view.id, k: "d", n };
        const { team, id } = view;
        return afterBoard(id, "d", () => {
          api().setPin(team, id, "d", n);
          return send();
        });
      } // DK/min by 0.01 (Adam 4:42 PM 12-22)
      if (set) {
        fresh();
        last = null;
        api().setRole(view.team, view.id, set.dataset.croleSet);
        return send();
      }
      if (clear && clear.dataset.crx === "m") return writeMinutes({ clear: true });
      if (clear) {
        fresh();
        last = null;
        const { team, id } = view,
          k = clear.dataset.crx;
        return afterBoard(id, k, () => {
          api().clearPin(team, id, k);
          return send();
        });
      }
    });
    const commit = (inp) => {
      if (!view || inp.readOnly) return;
      const k = inp.dataset.crk,
        text = inp.value.trim();
      if (k === "m") return writeMinutes({ typed: text });
      fresh();
      const { team, id } = view;
      if (text === "") {
        last = null;
        return afterBoard(id, k, () => {
          api().clearPin(team, id, k);
          return send();
        });
      }
      const n = Number(text);
      if (!Number.isFinite(n) || n < 0) {
        toast(`${k === "m" ? "Minutes" : "DK/min"} must be a number from 0 up.`, "err");
        return redraw();
      }
      // Enter then the box's change event: one commit, not two, whether or not the redraw has landed yet.
      const now = k === "m" ? view.row.min : view.row.rate;
      if (
        (view.row.pinned[k] && isNum(now) && Math.abs(now - n) < 1e-9) ||
        (last && last.id === view.id && last.k === k && last.n === n)
      )
        return;
      last = { id: view.id, k, n };
      return afterBoard(id, k, () => {
        api().setPin(team, id, k, n);
        return send();
      });
    };
    slot.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.target.matches("[data-crk]")) {
        e.preventDefault();
        commit(e.target);
      }
    });
    slot.addEventListener("change", (e) => {
      if (e.target.matches("[data-crk]")) commit(e.target);
    });
  };
}
