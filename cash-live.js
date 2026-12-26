// The live lineup beside the Cash ranks (Adam 1:47 PM 12-16), in the optimizer's place on that screen alone: the near-best Cash lineup the ranks like most with what he has pressed (cash-rank.js
// rankedLineup), what changed against the untouched one, and the one button that keeps it. Pure strings, drawn by cash-view.js; the seating is the app's own (slots.js arrangeForLateSwap, the order a Build's lineups take).
import { esc, money, ICON, oddsBadge, logo } from "./board-util.js?v=f5ab7a92f7e1";
import { isNum } from "./figures.js?v=f5ab7a92f7e1";
import { SLOTS, SALARY_CAP, arrangeForLateSwap, checkLineup, slotMask } from "./slots.js?v=f5ab7a92f7e1";
import { cutHtml, ONE_OF } from "./cash-cards.js?v=f5ab7a92f7e1";
import { tagsOf } from "./cash-temp.js?v=f5ab7a92f7e1";

const f1 = (v) => (isNum(v) ? v.toFixed(1) : "—");

/** The eight men of `ids` in their slots, or null when one is not on the board or they are not a legal lineup on it. rowOf(id) -> his board row; refMs: the clock a tip with no year is read on;
 *  seatsOf(p) -> his near-best seats at [PG, SG, SF, PF, C] (cash-rank.js rows' seats), when given the men sit by bestSeats in place of tip order. Pure. */
export function seatedLineup(ids, rowOf, refMs, seatsOf = null) {
  const men = (ids ?? []).map(rowOf);
  if (men.length !== SLOTS.length || !men.every(Boolean)) return null;
  const { ok, slots } = arrangeForLateSwap(men, { refMs });
  if (!(ok && checkLineup(slots).ok)) return null;
  const best = seatsOf ? bestSeats(slots, seatsOf) : null;
  return best && checkLineup(best).ok ? best : slots;
}

/**
 * The same eight men with each of PG, SG, SF, PF and C held by the man the near-best lineups seat there most, and the rest in G, F and UTIL (Adam 2:55 PM 12-23: the best play at each
 * position in its own spot; the lineup itself never changes). The legal arrangement with the most seats at the five positions; null when no seats are known. Pure.
 */
export function bestSeats(men, seatsOf) {
  const masks = men.map(slotMask),
    seats = men.map((p) => seatsOf(p) ?? null);
  if (!seats.some((s) => Array.isArray(s))) return null;
  const at = (k, i) => (Array.isArray(seats[k]) && Number.isFinite(seats[k][i]) ? seats[k][i] : 0);
  let bestScore = -1,
    best = null;
  const pick = (slot, used, order, score) => {
    if (slot === SLOTS.length) {
      if (score > bestScore) {
        bestScore = score;
        best = order.slice();
      }
      return;
    }
    for (let k = 0; k < men.length; k++) {
      if (used & (1 << k) || !(masks[k] & (1 << slot))) continue;
      order.push(k);
      pick(slot + 1, used | (1 << k), order, score + (slot < 5 ? at(k, slot) : 0));
      order.pop();
    }
  };
  pick(0, 0, [], 0);
  return best ? best.map((k) => men[k]) : null;
}

/** Whether a lineup goes against what he has pressed: a locked man missing from it, or an excluded or sat man in it. Pure. */
export function breaksList(ids, list) {
  const inIt = new Set(ids);
  return list.some((c) => (c.kind === "lock" ? !inIt.has(c.id) : c.kind !== "in" && inIt.has(c.id)));
}

const listed = (words, last) =>
  words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} ${last} ${words.at(-1)}`;
/** The kinds of man a set of spots takes, in words: "center", "guard", "power forward or center". */
function kindOf(slots) {
  const has = (k) => slots.includes(k),
    words = [];
  if (has("PG") && has("SG")) words.push("guard");
  else words.push(...["PG", "SG"].filter(has).map((k) => ONE_OF[k]));
  if (has("SF") && has("PF")) words.push("forward");
  else words.push(...["SF", "PF"].filter(has).map((k) => ONE_OF[k]));
  if (has("C")) words.push(ONE_OF.C);
  return listed(words, "or");
}
/**
 * Why the men he locked cannot all have a spot, and how many to take off; null when they can. men: their board rows. Of every set of spots, the one that leaves the most locked men standing is named, the
 * smallest such set when several do, so the number to take off is the number that makes the rest fit. Pure.
 */
export function spotProblem(men) {
  const off = (n) => `Take ${n} off.`;
  if (men.length > SLOTS.length)
    return `A lineup holds ${SLOTS.length} men and you locked ${men.length}. ${off(men.length - SLOTS.length)}`;
  const masks = men.map(slotMask);
  let worst = null;
  for (let set = 1; set < 1 << SLOTS.length; set++) {
    const slots = SLOTS.filter((_, i) => set & (1 << i)),
      n = masks.filter((m) => m && (m & set) === m).length,
      over = n - slots.length;
    if (over > 0 && (!worst || over > worst.over || (over === worst.over && slots.length < worst.slots.length)))
      worst = { slots, n, over };
  }
  if (!worst) return null;
  const { slots, n, over } = worst;
  return `Only ${slots.length} spots take a ${kindOf(slots)} (${listed(slots, "and")}) and you locked ${n}. ${off(over)}`;
}

const TAG_ICON = { lock: ICON.lock, excl: "", in: "", out: "" };
const tagHtml = (t) =>
  `<button class="lv-tag ${t.kind}" data-ck="${t.kind}" data-man="${esc(t.id)}" data-tag title="Take this off">${TAG_ICON[t.kind]}${esc(t.words)}<i aria-hidden="true">${ICON.x}</i></button>`;

/** A Questionable man's tag on his row, with his odds of playing: "Q/D 30%". q: his tag (cash-rank.js questionNow), or null. Pure. */
const questionHtml = (q) => (q ? oddsBadge(q.odds, q.src === "news" ? "Monster news" : "NBA injury report") : "");

/** One man of the lineup. Pure. */
const manHtml = (p, slot, x) =>
  `<div class="lv-row${x.locked.has(String(p.dk_id)) ? " lv-held" : x.fresh.has(String(p.dk_id)) ? " lv-new" : ""}" style="--c:${x.colourOf(p.team).t1}"><b class="lv-sl">${slot}</b>${cutHtml(p, x.head(p))}<div><button class="ck-name" data-dk-id="${esc(p.dk_id)}" data-fit="${esc(p.name)}" title="${esc(p.name)}">${esc(p.name)}</button><small>${logo(p.team)}${esc(p.team)} · ${Number.isInteger(p.salary) ? money(p.salary) : "—"}</small></div>` +
  `<span class="lv-marks">${questionHtml(x.questionOf(p))}${x.locked.has(String(p.dk_id)) ? `<em>LOCKED</em>` : x.fresh.has(String(p.dk_id)) ? `<em>NEW</em>` : ""}</span><strong>${f1(p.projection)}</strong></div>`;

const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
/** The quiet line for his real saved Cash picks, which never feed this lineup: how many, and the press that brings them here. saved: { locked, excluded } not here yet. Pure. */
export function savedLine(saved) {
  const parts = [
    saved.locked.length ? count(saved.locked.length, "lock") : null,
    saved.excluded.length ? count(saved.excluded.length, "exclude") : null,
  ].filter(Boolean);
  return parts.length
    ? `<div class="lv-saved">Your ${parts.join(" and ")} saved for Cash ${saved.locked.length + saved.excluded.length === 1 ? "is" : "are"} not used here. <button data-ckbring>Bring ${saved.locked.length + saved.excluded.length === 1 ? "it" : "them"} in</button></div>`
    : "";
}

/** How current the lineup is, and Re-run beside it. Its words are written straight onto the page every second (cash-view.js showTime), so they are no part of this markup and a second passing redraws nothing. */
const TIME_LINE = `<div class="lv-time"><div><span data-cktime="now"></span><small data-cktime="news"></small></div><button class="lv-over" data-ckrerun title="Check for new numbers now and work out the shares and this lineup again. It does not start a pull">Re-run</button></div>`;

/** How many lineups the shares on the cards are counted on, with the night's band: "80 lineups within 1% of the best". near: the near-optimal answer ({ lineups, pct, capped }), or null. Pure. */
export const nearLine = (near) =>
  near?.lineups > 0
    ? `<div class="lv-near" title="Every different lineup whose floor is within ${Number((near.pct * 100).toFixed(1))}% of the best one's. The percentages on the cards are shares of these. A lock changes the lineup above, not this count"><b>${near.lineups.toLocaleString("en-US")}${near.capped ? "+" : ""}</b> ${near.lineups === 1 ? "lineup" : "lineups"} within ${Number((near.pct * 100).toFixed(1))}% of the best</div>`
    : "";

/** The lineup's floor and how far it is under the top one: "Floor 259.4 · 1.3 under the top floor"; the floor alone when it is the top one. Pure. */
export function floorLine(floor, top) {
  if (!isNum(floor)) return "";
  const under = isNum(top) ? f1(top - floor) : "0.0";
  return `<div class="lv-under" title="What these eight give at the minutes each falls to on his worst 1 night in 4. The near-best lineup our Cash ranks like most">Floor ${f1(floor)}${Number(under) > 0 ? ` · ${under} under the top floor` : ""}</div>`;
}

/**
 * The panel. s: { near (nearLine's),  list (what he has pressed), nameOf(id), men (seatedLineup's eight, the last good ones when they are not the answer to this set, or null), total (projected), floor, top (the highest floor of any lineup), change (cash-temp.js lineupChange),
 * busy (the answer is on its way), old (the men are not the answer to what he has pressed on the board as it stands: greyed, with nobody marked and not for use), why (one plain sentence: no lineup for
 * this set, or null), words ([sentences]: men a board change took out of his changes, a team that could not be re-worked, the app out of reach), said (what Use as my working lineup did, or null), saved,
 * savedWhy (his saved picks could not be read, or null), questionOf(p) (his Questionable tag, or null), head, colourOf }. Pure.
 */
export function liveHtml(s) {
  const tags = tagsOf(s.list, s.nameOf),
    old = Boolean(s.old || s.busy || s.why);
  const x = {
    locked: new Set(old ? [] : s.list.filter((c) => c.kind === "lock").map((c) => c.id)),
    fresh: old ? new Set() : s.change.fresh,
    questionOf: s.questionOf,
    head: s.head,
    colourOf: s.colourOf,
  };
  const left = s.men ? SALARY_CAP - s.men.reduce((t, p) => t + p.salary, 0) : null,
    d = s.change.diff;
  const body = s.men
    ? `<div class="lv-men">${s.men.map((p, i) => manHtml(p, SLOTS[i], x)).join("")}</div>` +
      `<div class="lv-tot"><div><b>${f1(s.total)}</b>projected${d ? `<i class="${d > 0 ? "up" : "down"}" title="Against the lineup with nothing changed">${d > 0 ? "+" : "−"}${Math.abs(d).toFixed(1)}</i>` : ""}</div><div><b>${money(left)}</b>left</div></div>` +
      floorLine(s.floor, s.top) +
      nearLine(s.near) +
      // its total differs from the optimizer's own first lineup (Constellation's Best fit): two pick rules
      `<div class="lv-how">Picked by floor and the most-used men, not top projection.</div>` +
      (s.change.gone.length
        ? `<div class="lv-gone"><span>Dropped:</span> ${s.change.gone.map((id) => esc(s.nameOf(id))).join(", ")}</div>`
        : "")
    : `<div class="lv-none">${s.why ? "" : "Working out the best lineup…"}</div>`;
  return (
    `<div class="lv-h"><h2>Best lineup right now</h2>${tags.length ? `<button class="lv-over" data-ckover>Start over</button>` : ""}</div>` +
    TIME_LINE +
    `<div class="lv-tags">${tags.length ? tags.map(tagHtml).join("") : `<em>Lock, exclude, or put anyone in or out. This updates as you go.</em>`}</div>` +
    s.words.map((w) => `<div class="lv-word">${esc(w)}</div>`).join("") +
    (s.why ? `<div class="lv-why" role="alert">${esc(s.why)}</div>` : "") +
    `<div class="lv-wrap"><div class="lv-body${old ? " old" : ""}${s.busy ? " busy" : ""}">${body}</div>${s.busy && s.men ? `<div class="lv-wait" role="status">Working it out</div>` : ""}</div>` +
    `<button class="lv-use" data-ckuse${s.men && !old ? "" : " disabled"}>Use as my working lineup</button>` +
    (s.said ? `<div class="lv-said" role="status">${esc(s.said)}</div>` : "") +
    (s.savedWhy ? `<div class="lv-saved">${esc(s.savedWhy)}</div>` : savedLine(s.saved)) +
    `<div class="lv-foot">Only on this screen. Your player list and saved numbers stay as they are.</div>`
  );
}
