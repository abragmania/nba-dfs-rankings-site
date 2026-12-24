// The board's reading of the console (Adam, 11-07): who starts tonight (the S chip by each starter's name: green when a lineup source has
// confirmed him or he is Adam's own pick, orange when only expected), and Adam's typed minutes and DK/min, which the board's Min and DK/m TON
// cells show with an undo chip. Every write goes through the console (console-card.js), so the console stays the one place they are kept.
// The pure parts are tested in node; createBoardMarks wires them to the page.
import { esc, isoToEastern, slateRefMs } from "./board-util.js";
import { allStarted } from "./pull-now-fresh.js";
import { liveText } from "./console-marks.js";
import { syncWords } from "./console-auto.js";
import {
  staleOf,
  withFreshness,
  blockFresh,
  officialConfirmed,
  OFFICIAL_KEY,
  LINEUP_KEYS,
  LINEUP_LABEL,
  confirmedVote,
  pagesInPlay,
} from "./lineup-proposals.js";
import { newsRuling, newestStatusCards, statusEntries } from "./news-status.js";
import { createInstantPins } from "./instant-pins.js";
import { questionOf } from "./cash-rank.js";

const okBlock = (b) => b?.state === "ok" && Array.isArray(b.men);
const at = (iso) => (iso ? (isoToEastern(iso) ?? iso) : "time unknown");

/** The lineup sources naming a man in their five: [{ key, label, confirmed, at }]. latest: news/lineups/latest.json, or null. */
export function lineupClaims(latest, team, id) {
  const block = latest?.teams?.[team] ?? {},
    off = officialConfirmed(block);
  const pages = LINEUP_KEYS.filter(
    (k) =>
      okBlock(block[k]) &&
      blockFresh(latest, k, block[k]) &&
      block[k].men.some((m) => m.id != null && String(m.id) === String(id) && m.status !== "Out"),
  ).map((k) => ({
    key: k,
    label: LINEUP_LABEL[k],
    confirmed: block[k].confirmed === true,
    at: latest.sources?.[k]?.fetched_at ?? null,
  }));
  // the NBA's Confirmed five, first and with no age limit (Adam 9:05 AM 12-07; lineup-proposals.js OFFICIAL_KEY)
  return off?.men.some((m) => m.id != null && String(m.id) === String(id))
    ? [
        { key: OFFICIAL_KEY, label: LINEUP_LABEL[OFFICIAL_KEY], confirmed: true, at: off.confirmed_at ?? null },
        ...pages,
      ]
    : pages;
}

/**
 * Whether the lineup sources confirm he starts: { claims (lineupClaims), conf (the confirmed ones), solid, confs (the confirmed pages in play), inVote(keys) }. One rule for the START chip and for
 * what a confirmed start settles (startSettles), and it is the five's own (lineup-proposals.js confirmedVote, Adam 7:11 PM 12-23): the NBA's confirmed five, else he is in the confirmed pages'
 * man-by-man vote. inVote(keys): whether he is in the vote of those confirmed pages alone.
 */
function fiveRead(latest, team, id) {
  const claims = lineupClaims(latest, team, id),
    conf = claims.filter((c) => c.confirmed),
    block = latest?.teams?.[team] ?? {},
    inPlay = latest ? pagesInPlay(latest, team) : [],
    confs = inPlay.filter((k) => block[k].confirmed === true);
  const inVote = (keys) => keys.length > 0 && [...confirmedVote(block, keys, inPlay).q].some((x) => String(x) === String(id));
  // a man any page in play marks Out is never confirmed, however the vote counts him: the five leaves him out (fiveFor: Out, or disputed), so neither the chip nor his Questionable may stand on it
  const outOnPage = inPlay.some((k) => block[k].men.some((m) => m.id != null && String(m.id) === String(id) && m.status === "Out"));
  // the league's own Confirmed five decides alone, whatever a page says, as it does the five (lineup-proposals.js qualifying)
  const solid = officialConfirmed(block) ? conf.some((c) => c.key === OFFICIAL_KEY) : !outOnPage && conf.length > 0 && inVote(confs);
  return { claims, conf, solid, confs, inVote };
}

/**
 * When the lineup sources first confirmed him as they do now, in ms; null when they do not, or when that time is not known. The NBA's own five by the time it was first seen confirmed; with none, the
 * pages: the moment from which the confirmed pages standing by then kept him in their vote (confirmedVote) up to now. A page is dated by when it first showed this team's five as it reads now (five_since, stamped by
 * tools/lineups_read.mjs; a read saved before that stamp gives the page's last change), never by its latest fetch, which moves every few minutes on an unchanged five. A page that still marks him
 * Questionable or Doubtful in the five itself confirms nothing about the tag. Pure.
 */
function startSureMs(latest, team, id) {
  const { conf, solid, confs, inVote } = fiveRead(latest, team, id),
    time = (iso) => (Number.isFinite(Date.parse(iso ?? "")) ? Date.parse(iso) : null),
    official = conf.find((c) => c.key === OFFICIAL_KEY);
  if (official) return time(official.at);
  if (!solid) return null;
  // Every confirmed page in play is dated, the ones that leave him out too, and the vote is replayed as the pages came in: he is sure from the moment he entered the vote and stayed in it.
  // A page naming him with a doubt tag confirms nothing about the tag, so it has no vote here; one naming him with no time known gives no support; one leaving him out with no time known
  // counts against him from the start (an unknown time never settles a tag).
  const dated = [];
  for (const k of confs) {
    const block = latest.teams[team][k],
      src = latest.sources?.[k],
      man = block.men.find((m) => m.id != null && String(m.id) === String(id)),
      since = block.five_since !== undefined ? block.five_since : (src?.unchanged_since ?? src?.saved_at ?? src?.fetched_at);
    if (man && IN_DOUBT.test(man.status ?? "")) continue;
    if (time(since) !== null) dated.push({ k, ms: time(since) });
    else if (!man) dated.push({ k, ms: -Infinity });
  }
  dated.sort((a, b) => a.ms - b.ms);
  let sure = null;
  for (let i = 0; i < dated.length; i++) {
    if (i + 1 < dated.length && dated[i + 1].ms === dated[i].ms) continue; // pages dated alike come in together
    const now = inVote(dated.slice(0, i + 1).map((d) => d.k));
    sure = now ? (sure ?? dated[i].ms) : null;
  }
  return Number.isFinite(sure) ? sure : null;
}
/** A lineup page's own flag on a man of its five: he may not play ("Questionable", "Questionable (undetermined)", "Doubtful", a square the reader could not map). */
const IN_DOUBT = /question|doubt|gtd|game[- ]time|^\s*[qd]\b|unknown/i;

/**
 * Whether a confirmed start has settled a man's Questionable tag (Adam 1:13 PM 12-16): the sources confirm he starts (startSureMs), and neither the Monster news card nor the NBA report tagged him
 * after that confirmation, the later word winning as it does between a card and a lineup page (news-model.js teamModel). The report repeats a standing tag in every edition, so its tag counts from
 * when it was put on (q_facts.tag_ms), not from the newest edition. A tag whose time is not known is never settled: nothing says the confirmation came after it, and a man wrongly cleared loses
 * his Q and can be made a lock. p: his board row; inj: his news ruling ({ word, at }) or null. Pure.
 */
export function startSettles(latest, p, inj) {
  const tags = [];
  if (questionOf({}, inj?.word)) tags.push(inj.at);
  if (p.nba_status === "Questionable") tags.push(p.q_facts?.tag_ms);
  if (!tags.every(Number.isFinite)) return false;
  const sure = startSureMs(latest, p.team, p.dk_id);
  return sure !== null && tags.every((at) => at <= sure);
}

/**
 * The S chip for one man, or null when the console does not start him. v: the console's boardView entry for him; latest: the lineup read;
 * pullAt: the TwoGun pull's time text. { state: "confirmed" | "expected", title }. His own S mark counts as his pick: confirmed, "yours".
 */
export function starterChip(v, latest, id, pullAt) {
  if (!v || v.role !== "starter") return null;
  const { claims, conf, solid } = fiveRead(latest, v.team, id);
  if (v.starterBy === "yours")
    return { state: "confirmed", title: "Starting: yours (you marked him S in the console)" };
  if (solid)
    return {
      state: "confirmed",
      title: `Confirmed starter: ${conf.map((c) => `${c.label} confirmed lineup, ${at(c.at)}`).join("; ")}`,
    };
  const why = [
    v.starterBy === "usual" ? "he has been starting, or is next on the depth chart with a starter out" : null,
    v.starterBy === "read" && !claims.length ? "the last lineup read's five" : null,
    v.starterBy === "twogun" ? `TwoGun's five, no depth chart for his team${pullAt ? `, ${pullAt}` : ""}` : null, // TwoGun is named only where its flags are the source
    ...claims.map((c) => `${c.label} projected lineup, ${at(c.at)}`),
  ].filter(Boolean);
  return { state: "expected", title: `Expected starter, not confirmed: ${why.join("; ") || "the console's five"}` };
}

export const RECENT_STARTS_GAMES = 10,
  RECENT_STARTS_MIN = 5;
/** His last 10 games played this season (rows: the Console's tier rows [min, started 1|0|null, date]) as { n, started, last }; n counts games with a start flag, last is the newest game's flag (1 started, 0 bench, null none; Adam 3:43 PM 12-10). Pure. */
export function recentStarts(rows) {
  const last = [...(rows ?? [])]
    .sort((a, b) => (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0))
    .slice(-RECENT_STARTS_GAMES)
    .filter((r) => r[1] === 1 || r[1] === 0);
  return {
    n: last.length,
    started: last.filter((r) => r[1] === 1).length,
    last: last.length ? last[last.length - 1][1] : null,
  };
}
// Only clear cases get an arrow (Adam 3:43 PM 12-10): 7 of 10 or more is a usual starter, 3 of 10 or fewer a usual bench man.
export const USUAL_STARTER_SHARE = 0.7,
  USUAL_BENCH_SHARE = 0.3;
/** True when he usually starts (started / n at least 0.7), false when he usually does not (at most 0.3), null in between or with fewer than 5 games to go on. */
export const usuallyStarts = (rec) => {
  if (!rec || rec.n < RECENT_STARTS_MIN) return null;
  const share = rec.started / rec.n;
  return share >= USUAL_STARTER_SHARE ? true : share <= USUAL_BENCH_SHARE ? false : null;
};

/**
 * The START / BENCH pill for one man (Adam 3:07 PM 12-10), or null for a man Out tonight. { role: "start" | "bench", state: "confirmed" | "expected", unusual, title }.
 * A starter: starterChip's own call. A bench man: confirmed when his team's five is confirmed, i.e. every man the console starts for the team is a confirmed starter
 * (the league's official five confirms alone); else expected. unusual (Adam 3:09 PM 12-10): a START for a man who usually does not start (3 of 10 or fewer), a BENCH for one who usually does
 * (7 of 10 or more; Adam 3:43 PM 12-10) (v.recent, recentStarts); also any man whose role tonight differs from his last game (v.recent.last); otherwise no arrow, the 7/3 rule never with fewer than 5 games. mates: the console's entries for his team's men ([ [id, v] ]).
 */
export function roleChip(v, latest, id, pullAt, mates = []) {
  if (!v || v.out || v.role === "out") return null;
  const usual = usuallyStarts(v.recent),
    lastG = v.recent ? v.recent.last : null,
    rec = v.recent && v.recent.n > 0 ? `; started ${v.recent.started} of his last ${v.recent.n}` : "";
  let chip;
  if (v.role === "starter") {
    const c = starterChip(v, latest, id, pullAt);
    if (!c) return null;
    chip = { role: "start", ...c, unusual: usual === false || lastG === 0 };
  } else {
    const five = mates
      .filter(([, m]) => m && m.team === v.team && m.role === "starter" && !m.out)
      .map(([mid, m]) => starterChip(m, latest, mid, pullAt));
    const sure = five.length > 0 && five.every((c) => c?.state === "confirmed");
    chip = sure
      ? {
          role: "bench",
          state: "confirmed",
          unusual: usual === true || lastG === 1,
          title: `Bench: his team's five is confirmed (${five[0].title.replace(/^Confirmed starter: /, "").replace(/^Starting: /, "")})`,
        }
      : {
          role: "bench",
          state: "expected",
          unusual: usual === true || lastG === 1,
          title: "Expected bench, his team's five not confirmed yet",
        };
  }
  const flip =
    chip.role === "start"
      ? lastG === 0
        ? "; came off the bench last game"
        : ""
      : lastG === 1
        ? "; started last game"
        : ""; // a change from his last game (Adam 3:43 PM 12-10)
  const why =
    chip.role === "start"
      ? usual === false
        ? " (not usually a starter)"
        : ""
      : usual === true
        ? " (usually a starter)"
        : "";
  return chip.unusual ? { ...chip, title: `${chip.title}${rec}${flip}${why}` } : chip;
}

/** The pill's markup: START or BENCH, green when confirmed, orange when expected; an arrow inside for an unusual one (up for a start, down for a bench). */
/** The Lineups tab's small dot for the same chip (Adam 3:24 PM 12-10): filled = starter, ring = bench; green confirmed, orange expected; the Player list pill's own title. */
export const roleDotHtml = (chip) =>
  chip
    ? `<span class="rdot ${chip.role === "bench" ? "bench" : "start"} ${chip.state}" title="${esc(chip.title)}"></span>`
    : "";
export const starterChipHtml = (chip) =>
  chip
    ? `<span class="schip ${chip.role ?? "start"} ${chip.state}" title="${esc(chip.title)}">${chip.unusual ? (chip.role === "bench" ? "\u25BC " : "\u25B2 ") : ""}${chip.role === "bench" ? "BENCH" : "START"}</span>`
    : "";

/** The Player list's mark (Adam 11:21 AM 12-21): every man has a filled dot, orange until his team's five is confirmed and green once it is; BENCH, and START or BENCH with the arrow for an unusual one, stand beside it in one colour. */
export const listRoleHtml = (chip) =>
  !chip
    ? ""
    : roleDotHtml({ ...chip, role: "start" }) +
      (chip.role === "bench" || chip.unusual ? starterChipHtml({ ...chip, state: "plain" }) : "");

/** His typed minutes a later role change set aside (typed-aside.js): a small restore button in the undo chip's place; its hover says what happened. Nothing when none is set aside. */
export const asideChipHtml = (id, mark) =>
  mark?.aside
    ? `<button class="cundo" type="button" data-mrestore="${esc(id)}" title="${esc(`${mark.aside.words.charAt(0).toUpperCase()}${mark.aside.words.slice(1)}. Click to use it again`)}">&#8617;</button>`
    : "";
/** The figure the chip goes back to (the engine's: mark.live), as the cell shows it: whole minutes, DK/min to two places; "" when there is none (Adam 5:25 PM 12-03: the chip says what it reverts to). */
const revertFig = (kind, mark) =>
  typeof mark.live !== "number" ? "" : kind === "m" ? String(Math.round(mark.live)) : mark.live.toFixed(2);
/** An undo chip on a Min (m) or DK/m TON (d) cell: one click drops his typed number, on a started team too (Adam 7:08 PM 12-17). */
export const undoChipHtml = (id, kind, mark) => {
  if (!mark) return "";
  const fig = revertFig(kind, mark),
    what = kind === "m" ? "minutes" : "DK/min";
  const hover = fig
    ? `Your typed ${what}; the engine has ${fig}. Click to go back`
    : `Your typed ${what}; the engine has no figure. Click to drop it`;
  return `<button class="cundo" type="button" data-unmark="${kind}" data-id="${esc(id)}" title="${esc(hover)}">&#8634;</button>`; // arrow only (Adam 10:39 AM 12-04: no old figure on the cell); the figure is in the hover
};

/**
 * deps: { api, slate() -> the slate on show, console (boardView, setMark, dropMark, syncState), toast, pullAt() -> the pull's time text, onChange() (redraw rows),
 * noteEl (the line above the list where the send's state shows), restack() (the rows on show built again from the server's rows with every guess, board-saves.js) }.
 * Returns { refresh({ news }), of(id) -> { chip, m, d } or null, setPin(id, kind, v), drop(id, kind), reset(), over(row), flush() }. A typed number shows on his row at once (instant-pins.js).
 */
export function createBoardMarks({
  api,
  slate,
  console: cons,
  toast,
  pullAt,
  onChange,
  noteEl = null,
  players = () => [],
  reload = async () => {},
  restack = () => {},
  timers = globalThis,
  now = Date.now,
}) {
  let view = null,
    viewOn = null, // the slate `view` was read for
    latest = null,
    newsState = null,
    noteShown = "",
    newsGen = 0,
    gen = 0,
    statusCards = new Map(),
    newsCards = new Map(),
    byId = new Map(),
    byFor = null;
  /** The news state as it is told: an old read is no longer said once every game has started. Asked of the clock each time, since no new read comes when the last game starts. */
  const toldState = () => {
    const ms = now();
    return newsState?.stale && allStarted(players(), ms, slateRefMs(slate()) ?? ms) ? { started: true } : newsState;
  };
  /** The problem with the lineup/news read, in words, or "" (shown with the send state above the list, so it is not only in the console log). */
  const newsProblem = () => {
    const st = toldState();
    return st?.failed
      ? `Lineup news could not be read: ${st.why}`
      : st?.stale
        ? `Lineup news is ${Number.isFinite(st.ageMin) ? `${st.ageMin} min old` : "old (age not known)"}, so it is not used`
        : ""; // finding 11 (Adam 2:08 PM 12-05): a routine stale state reads amber
  };
  const note = () => {
    if (noteEl) {
      const bad = newsProblem(),
        html =
          api2.syncHtml() +
          (bad ? `<div class="syncnote ${newsState?.failed ? "err" : "warn"}"><b>${esc(bad)}</b></div>` : "");
      if (html === noteShown) return; // asked at every check for new numbers: the same words are never drawn again
      noteShown = html;
      noteEl.innerHTML = html;
      noteEl.hidden = !html;
    }
  };
  /** The lineup/news read, on its own: when it settles and is still the newest one for the slate on show it sets latest, the status cards and the news state, and redraws.
   *  Never touches `view`. A throw anywhere in the chain comes back as a failed read with its reason, never as the console's fault. */
  function readNews(name) {
    const ng = ++newsGen;
    return api(`/api/slate/${encodeURIComponent(name)}/news-lineups`)
      .then((r) => {
        const now = Number.isFinite(r?.now_ms) ? r.now_ms : Date.now();
        if (r?.state !== "ok")
          return { st: { failed: true, why: `the server answered "${r?.state ?? "nothing"}"` }, l: null };
        const stale = staleOf(r.latest, now);
        const official = stale && Object.values(r.latest?.teams ?? {}).some((b) => officialConfirmed(b)); // the NBA's Confirmed fives still chip their men when every page is stale (no news ruling: monster_news dropped)
        return stale
          ? {
              st: { stale: true, ageMin: stale.ageMin },
              l: official ? { ...withFreshness(r.latest, now), monster_news: null } : null,
            }
          : { st: { ok: true }, l: withFreshness(r.latest, now) };
      })
      .catch((e) => {
        console.warn("lineup read for the S chips:", e.message);
        return { st: { failed: true, why: e.message }, l: null };
      })
      .then((out) => {
        if (ng !== newsGen || name !== slate()) return;
        latest = out.l;
        newsState = out.st;
        statusCards = newestStatusCards(statusEntries(latest?.monster_news)); // a stale or failed read is null here, so it gives no ruling
        newsCards = newestStatusCards(latest?.monster_news?.cards); // the player panel's News box shows news alone, never a square of the status list
        note();
        onChange();
      });
  }
  /** news: read the lineup page again too (a new slate or pull); without it only the console's work is read again (after each change there). The two reads are independent:
   *  the console read only ever writes `view`, the lineup read only `latest`, so neither waits for or overwrites the other. */
  async function refresh({ news = true } = {}) {
    const name = slate(),
      g = ++gen;
    if (!name) return;
    const np = news ? readNews(name) : null;
    try {
      const v = await cons.boardView(name);
      if (g !== gen || name !== slate()) return np;
      view = v;
      viewOn = name;
    } catch (e) {
      if (g !== gen) return np;
      view = null;
      viewOn = null;
      toast(`The board could not read the console (starters and your typed numbers): ${e.message}`, "err");
    }
    note();
    onChange();
    instant.check(); // the console's send state moved (its redraw calls this): a typed number whose send has settled shows the server's figures
    return np;
  }
  const manOf = (id) => {
    const list = players();
    if (byFor !== list) {
      byFor = list;
      byId = new Map(list.map((p) => [String(p.dk_id), p]));
    } // rebuilt when the page swaps in a new player list
    return byId.get(String(id));
  };
  /** The news ruling for a man's injury badge (news-status.js), or null to keep TwoGun's word. */
  const ruling = (id) => {
    const card = statusCards.get(String(id));
    if (!card) return null;
    const p = manOf(id);
    return p ? newsRuling({ card, tgStatus: null, tgSince: null, viewOut: Boolean(view?.[String(id)]?.out) }) : null;
  };
  let mateView = null,
    mateMap = new Map();
  /** The console's entries for one team, [[id, v]], cached while the view stands (one pass per redraw, not one per row). */
  const matesOf = (team) => {
    if (mateView !== view) {
      mateView = view;
      mateMap = new Map();
    }
    if (!mateMap.has(team))
      mateMap.set(
        team,
        Object.entries(view ?? {}).filter(([, m]) => m.team === team),
      );
    return mateMap.get(team);
  };
  const teamOf = (id) => view?.[String(id)]?.team ?? null;
  /** The console write behind a typed number: every refusal is said (Adam, 11-07): not on the console, Out there, or the console could not load. Never rejects.
   *  onSlate: the slate the number was made on; "skipped" (counted and said by instant-pins.js) when another slate is on show by the time it is written. */
  async function handPin(id, kind, value, onSlate = slate()) {
    if (onSlate !== slate()) return "skipped";
    try {
      // His team is all the write needs (an Out man is refused by the write itself): when the console's work for this slate is loaded and the board's last read of it
      // has him, that read is used, so his number goes out at once; else the console's work is read first (Adam 12-23: the full read took about half a second a number).
      const known = viewOn === onSlate && teamOf(id) && cons.loaded?.(onSlate) === true;
      if (!known) {
        const v = await cons.boardView(onSlate); // the console's work for this slate, read fresh
        if (onSlate !== slate()) return "skipped"; // the slate changed while it was read: never written to the new one
        view = v;
        viewOn = onSlate;
      }
      const team = teamOf(id);
      if (!team) {
        toast("He is not on the console for this slate, so his number cannot be kept.", "err");
        return false;
      }
      const mark = cons.syncState?.()?.seq; // the console's newest send before his number is written: only a later one carries it (review 11-21 F8)
      if (cons.setMark(team, String(id), kind, value) === false) {
        toast("He is Out in the console, so a typed number is not used. Bring him back in there first.", "err");
        return false;
      }
      return { ok: true, mark: Number.isFinite(mark) ? mark : null };
    } catch (e) {
      toast(`Your number was not kept: ${e.message}`, "err");
      return false;
    }
  }
  /** quiet: his undo already stopped a number of his still queued or being written (Adam 12-23: no note for that), so finding nothing more to drop is not said. */
  function dropNow(id, kind, quiet = false) {
    const team = teamOf(id);
    if (!team) {
      if (!quiet) toast("He is not on the console for this slate.", "err");
      return;
    }
    try {
      if (cons.dropMark(team, String(id), kind) === false && !quiet)
        toast("Nothing to drop: that number is no longer his on the console.", "err");
    } catch (e) {
      toast(`Your number was not dropped: ${e.message}`, "err");
    }
  }
  const instant = createInstantPins({
    players,
    slate,
    hand: handPin,
    syncState: () => cons.syncState?.() ?? null,
    teamOf,
    restack,
    onChange,
    toast,
    timers,
  });
  const api2 = {
    refresh,
    /** How the lineup/news read stands: null (not read yet), { ok }, { stale, ageMin }, { started } (an old read once every game has started) or { failed, why }; the player panel says so instead of "no news". */
    newsState: toldState,
    /** The line above the list judged against the clock again (board-sync.js, at each check). */
    note,
    /** The console's send state moved (a send began or settled; his work did not): the line above the list is drawn again and a typed number whose send has settled shows the server's figures,
     *  at once, with no read of the console's work (Adam 12-23: that read held his number pending for a second after its send had landed). */
    synced() {
      note();
      instant.check();
    },
    /** Whether a confirmed start has settled his Questionable tag, for the cash ranks (startSettles). */
    settled(id) {
      const p = manOf(id);
      return Boolean(p && latest && startSettles(latest, p, ruling(id)));
    },
    of(id) {
      const v = view?.[String(id)],
        inj = ruling(id),
        nc = newsCards.get(String(id));
      const settled = api2.settled(id);
      if (!v && !inj && !nc && !settled) return null;
      // news: his newest status card whole (label, body, at), for the player panel's News box, shown in full.
      return {
        chip: v ? roleChip(v, latest, id, pullAt(), matesOf(v.team)) : null,
        m: v?.marks?.m ?? null,
        d: v?.marks?.d ?? null,
        inj,
        settled,
        news: nc ? { label: nc.label ?? null, body: nc.body ?? null, at: nc.at ?? null } : null,
      };
    },
    /** His typed minutes (m) or DK/min (d), from the Min cell's - and +, its box or the DK/m TON box: on his row at once, to the console after the quiet time (instant-pins.js). Resolves true when kept; never rejects. */
    setPin: (id, kind, value) => instant.press(id, kind, value),
    /** His set-aside typed minutes back in use: a Console number re-stamped (console restoreTyped, sent at once); a Minutes-page number typed again as it was on the Minutes route, then the slate read again. Never rejects. */
    async restore(id) {
      const p = players().find((x) => String(x.dk_id) === String(id)),
        team = teamOf(id) ?? p?.team ?? null;
      try {
        if (teamOf(id) && cons.restoreTyped(team, String(id)) !== false) return;
        const a = p?.ours?.min_aside;
        if (!a || !team) {
          toast("Nothing to bring back: he has no typed minutes set aside now.", "err");
          return;
        }
        await api(`/api/minutes/${encodeURIComponent(slate())}/team/${encodeURIComponent(team)}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "minutes", id: String(id), value: a.value }),
        });
        await reload();
      } catch (e) {
        toast(`Your number was not brought back: ${e.message}`, "err");
      }
    },
    /** His undo chip. A number of his not yet sent goes with it; one being written now lands first, so the undo is the last word (a promise then). */
    drop(id, kind) {
      const queued = instant.cancel(id, kind) === true;
      const going = instant.inFlight(id, kind);
      if (going) return going.then(() => dropNow(id, kind, true));
      dropNow(id, kind, queued);
    },
    /** A new slate on show (board.js loadSlate, only when the slate's name changes): his numbers still on their way belong to the slate he left (instant-pins.js reset). */
    reset: () => instant.reset(),
    /** A row with his typed numbers on their way laid on, as a copy (board-saves.js overlay asks this for every row). */
    over: (row) => instant.over(row),
    /** His numbers waiting in the line handed off now; resolves once the line is idle (a slate switch and a build wait on it). */
    flush: () => instant.flush(),
    /** The send's state as the board shows it (console-auto.js syncWords): a line above the rows unless the board and optimizer are up to date. */
    syncHtml() {
      const w = syncWords(cons.syncState?.());
      if (w.cls === "ok" || (w.cls === "busy" && !w.lines.length)) return ""; // a send under way is not drawn: the list would jump on every change
      return `<div class="syncnote ${w.cls}"><b>${esc(w.text)}</b>${w.lines.map((l) => `<span>${esc(l)}</span>`).join("")}</div>`;
    },
  };
  return api2;
}
