// The board's own refresh: a light check of the slate's pull stamp every 15 seconds while the page is in view (once a minute when it is not), the slate fetched only when the stamp changes, and figures updated in place. Never a page reload.
// The decisions here are pure and tested in node; createRefresher takes everything it touches as arguments, and board.js owns the drawing.
import { isoToEastern } from "./board-util.js?v=21d7195c6cfe";
import { pullTime } from "./console-render.js?v=21d7195c6cfe";
import { cleanWork } from "./worklineup.js?v=21d7195c6cfe";
import { goneSlots } from "./lateswap.js?v=21d7195c6cfe";

/** Between two checks of a page out of view; check-clock.js has the shorter time of one in view. */
export const CHECK_MS = 60_000;
/** The longest a build waits for the page to read the slate again before it shows itself as it is. */
export const CATCH_UP_MS = 8000;

/** The newest slate's name in a list of { slate } (names sort by date), or null for none. Pure. */
export const newestSlate = (slates) =>
  Array.isArray(slates) && slates.length ? slates.map((x) => String(x.slate)).reduce((a, b) => (b > a ? b : a)) : null;

/** The slate a plain address opens: the one the app marks active (a day with a main and a late slate), else the newest. Pure. */
export const defaultSlate = (slates) => slates?.find((s) => s.active)?.slate ?? newestSlate(slates);

const SLATE_NAME = /^\d{4}-\d{2}-\d{2}-[a-z0-9]+$/;
/**
 * The slate to open: the one a `?slate=` names, else defaultSlate's. The menu offers the current day only (Adam 1:20 PM 12-01), so a past slate is opened by its address alone and
 * is never swapped for another night: any well-formed name is opened, and one that does not exist fails with the app's own "No such slate." (review 12-01, round 2). Pure.
 */
export const pickSlate = (slates, want) =>
  slates.some((x) => x.slate === want) || (typeof want === "string" && SLATE_NAME.test(want))
    ? want
    : defaultSlate(slates);

/** The words the slate menu gives a slate it no longer lists (a past slate opened by its address). */
export const PAST_SLATE_WORDS = "a past slate, no longer in the menu";

/** The address bar's query for the slate on show: no `?slate=` for the one a plain address opens (a refresh on a later day opens that day's), `?slate=` for any other; the console view rides along. Pure. */
export function slateQuery(name, slates, consoleOn = false, path = "/") {
  const q = new URLSearchParams();
  if (name !== defaultSlate(slates)) q.set("slate", name);
  if (consoleOn) q.set("view", "console");
  const s = q.toString();
  return s ? `?${s}` : path;
}

/**
 * What a fresh slate list means for the page. before: the list the page knew; fresh: the list just read; showing: the slate on show.
 * { slates, switchTo }: switchTo is the new newest slate when one appeared and he was on the previous newest; null otherwise (an older pick stays, the menu still gains the new slate).
 * A past slate opened by its address (never in the list) stays on show. An unreadable or empty fresh list changes nothing. Pure.
 */
export function followNewest({ before, fresh, showing }) {
  if (!Array.isArray(fresh) || !fresh.length) return { slates: before, switchTo: null };
  if (JSON.stringify(fresh) === JSON.stringify(before)) return { slates: before, switchTo: null }; // nothing changed: the same list object, so no redraw
  const was = newestSlate(before),
    now = newestSlate(fresh);
  const listed = Array.isArray(before) && before.some((x) => x.slate === showing);
  if (!fresh.some((x) => x.slate === showing)) return { slates: fresh, switchTo: listed ? now : null }; // the slate on show left the list: the newest; a past slate he opened by its address stays
  return { slates: fresh, switchTo: was !== null && now > was && showing === was ? now : null };
}

/**
 * What a check's stamp asks for. "none": nothing new. "wait": new, but a build is running, so the next check takes it. "fetch": get the slate. A moved news stamp is a fetch too (Adam 8:01 PM 12-02:
 * a man our engine put Out from a lineup read stayed In on open pages): the engine's Outs follow the lineup read, so the rows must be read again, not only the News tab. Pure.
 */
export function decideCheck({ stamp, lastStamp, busy, news = null, lastNews = null }) {
  if (stamp === lastStamp && news === lastNews) return "none";
  return busy ? "wait" : "fetch";
}

/** The part of a stamp that moves when his marks and lineups came over from his other computer (server/slate/pull-moves.js marksPart), or "" with none. Pure. */
export const marksIn = (stamp) => /\|marks:([^|]*)/.exec(String(stamp ?? ""))?.[1] ?? "";

/**
 * The rows after a new slate: the server's, which already carry his overrides on top of the new figures, in its order. The row he is typing in keeps what it shows, its new
 * version waiting in `held` (null when the new slate drops him) until he leaves it. Picks, filters, settings and lineups are not inputs, so nothing here can touch them. Pure.
 * { players, held: Map of id to row or null, added: names, removed: names }.
 */
export function mergeFresh(current, fresh, typingId = null) {
  const was = new Set(current.map((p) => p.dk_id)),
    now = new Set(fresh.map((p) => p.dk_id));
  const held = new Map();
  const players = fresh.map((p) => {
    if (p.dk_id !== typingId) return p;
    held.set(p.dk_id, p);
    return current.find((c) => c.dk_id === typingId) ?? p;
  });
  const typed = current.find((c) => c.dk_id === typingId);
  if (typed && !now.has(typingId)) {
    held.set(typingId, null);
    players.push(typed);
  }
  return {
    players,
    held,
    added: fresh.filter((p) => !was.has(p.dk_id)).map((p) => p.name),
    removed: current.filter((p) => !now.has(p.dk_id)).map((p) => p.name),
  };
}

/** The rows with what was held put in: a new version in his place, a man the new slate dropped gone. Pure. */
export function applyHeld(players, held) {
  return players.flatMap((p) => {
    if (!held.has(p.dk_id)) return [p];
    const row = held.get(p.dk_id);
    return row ? [row] : [];
  });
}

/** Every man this page has held, id to his last row, so a man a new pull drops can still be named on a card or in a refusal. Pure: a new Map. */
export function rememberRows(known, rows) {
  const out = new Map(known);
  for (const p of rows) out.set(p.dk_id, p);
  return out;
}

/** The names on a slate's Out list. Pure. */
export const outNamesOf = () => new Set(); // TwoGun's Out list is never read (Adam 11-19); an Out man is on the board, judged by outFor

/** Why a slate answer must not be drawn; null when it may. An empty or malformed answer is a failure, never an empty board (the old numbers stay). Pure. */
export function freshProblem(fresh) {
  if (!Array.isArray(fresh?.players)) return "the new slate came back with no player list";
  if (!fresh.players.length) return "the new slate came back with no players";
  if (!Array.isArray(fresh.games)) return "the new slate came back with no game list";
  return null;
}

/** The pull a slate's figures came from: { key, label } from built_from's last segment, else as_of.pull_started; nulls when neither reads. Pure. */
export function pullOf(slate) {
  const stamp = String(slate?.built_from ?? "")
    .split(/[\\/]/)
    .at(-1);
  const shown = stamp ? pullTime(stamp) : null;
  if (shown && shown !== stamp) return { key: stamp, label: shown };
  const at = slate?.as_of?.pull_started,
    label = isoToEastern(at);
  return label ? { key: at, label } : { key: null, label: null };
}

/** A build key with the men off the slate taken out. A key that is not this shape is compared as its own text, so a redraw never throws on one. */
function onSlateText(key, narrow) {
  try {
    return JSON.stringify(narrow(JSON.parse(key)));
  } catch (e) {
    return `unread ${e instanceof SyntaxError || e instanceof TypeError ? key : String(e)}`;
  }
}
const picksOnSlate = (key, byId) =>
  onSlateText(key, (lists) => lists.map((list) => list.filter((id) => byId.has(id)).sort()));
/** Whether the picks differ from a build's, a man off the slate on either side counting for nothing. Pure. */
export const picksMoved = (atKey, nowKey, byId) => picksOnSlate(atKey, byId) !== picksOnSlate(nowKey, byId);
const limitsOnSlate = (key, byId) =>
  onSlateText(key, (limits) =>
    Object.entries(limits ?? {})
      .filter(([id]) => byId.has(id))
      .sort(([a], [b]) => a.localeCompare(b)),
  );
/** Whether the Min % and Max % differ from a build's, likewise. Pure. */
export const limitsMoved = (atKey, nowKey, byId) => limitsOnSlate(atKey, byId) !== limitsOnSlate(nowKey, byId);
const oversOnSlate = (key, byId) =>
  onSlateText(key, (rows) =>
    rows.filter(([id]) => byId.has(id)).sort(([a], [b]) => String(a).localeCompare(String(b))),
  );
/** Whether his override inputs differ from a build's, likewise. Pure. */
export const oversMoved = (atKey, nowKey, byId) => oversOnSlate(atKey, byId) !== oversOnSlate(nowKey, byId);
/** The row fields an overrides or console answer owns (`auto`: which of a row's figures news or the engine wrote, so the marks follow every answer). */
export const OV_KEYS = [
  "projection",
  "value",
  "proj_own",
  "base",
  "ovr",
  "auto",
  "stale_auto",
  "proj_note",
  "starred",
  "minutes",
  "base_minutes",
  "his",
  "modes",
]; // his: his own In or Out call (out-pool.js); stale_auto / proj_note: a send's number the board did not use, and why; modes: each mode's thumbs and stars (mode-rows.js), shown by board-saves.js overlay
/** A board row with the server's answer for him taken onto it: the override fields come from the answer, and a field the answer lacks is dropped. Pure. */
export function takeAnswer(p, f) {
  const next = { ...p };
  for (const k of OV_KEYS) {
    if (k in f) next[k] = f[k];
    else delete next[k];
  }
  return next;
}
/** The key a build compares his overrides with: what he typed and bumped, never a figure a new pull moves. Pure. */
export const overrideKey = (players) =>
  JSON.stringify(players.filter((p) => p.ovr).map((p) => [p.dk_id, p.ovr.steps, p.ovr.projection, p.ovr.proj_own]));

/** The picks as the board acts on them: only men on the slate. A view, never stored over the picks: a man who leaves and comes back is locked on the board as he still is in the server's file. Pure. */
export function picksOnBoard(picks, byId) {
  const keep = (list) => list.filter((id) => byId.has(id));
  return {
    locked: keep(picks.locked),
    excluded: keep(picks.excluded),
    ...(picks.unreadable ? { unreadable: picks.unreadable } : {}),
  }; // a mode the server could not read stays marked (board-saves.js picksByMode)
}

/**
 * What a roster change leaves of the state that names men. A man off the slate leaves the picks and the working lineup, and is named; a team or game filter that left the slate
 * ends. A late swap slot is never opened here: a gone man stays and is listed in `lsGone`, and Build refuses until Adam decides. Nothing is changed in place. Pure.
 * in: { byId, picks, work, workReady, ls: { slots, last } or null, filters: { teams, game }, teamsOn, gamesOn, nameOf(id) }.
 */
export function rosterCleanup({ byId, picks, work, workReady, ls, filters, teamsOn, gamesOn, nameOf }) {
  const next = picksOnBoard(picks, byId);
  const dropped = [...picks.locked, ...picks.excluded].filter((id) => !byId.has(id)).map(nameOf);
  const cleaned = workReady ? cleanWork(work, byId) : work;
  const workLeft = workReady ? work.filter((id) => id != null && !cleaned.includes(id)).map(nameOf) : [];
  return {
    picks: next,
    dropped,
    work: cleaned,
    workLeft,
    lsGone: ls ? goneSlots(ls.slots, byId, ls.last) : [],
    filters: {
      teams: filters.teams.filter((t) => teamsOn.includes(t)),
      game: filters.game != null && gamesOn.includes(filters.game) ? filters.game : null,
    },
  };
}

const et = (ms) => isoToEastern(new Date(ms).toISOString());

/** The small line under the banner. s: { pull (its time, in words), updatedMs, failed: { ms, reason } or null, added, removed, consoleOpen }. Pure. */
export function statusLine(s) {
  const from = s.pull ? ` from the ${s.pull} pull` : "";
  const head = s.failed
    ? `Could not check for new numbers at ${et(s.failed.ms)} (${s.failed.reason}), so these may be stale. Numbers${from}, last updated ${et(s.updatedMs)}.`
    : `Numbers${from}, updated ${et(s.updatedMs)}.`;
  const men = [
    s.added?.length ? `Added ${s.added.join(", ")}.` : "",
    s.removed?.length ? `Removed ${s.removed.join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
  return [
    head,
    s.waiting ? "New numbers waiting; they go on when you finish here." : "",
    men,
    s.consoleOpen ? "The console shows the pull it opened with; open it again for new numbers." : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * One check at a time. deps: api(url), name() (the slate on show), busy() (a build running, a form holding focus, a press under way), saves() (a count that moves with every override write), apply(slate) (draws it),
 * status({ failed }) after each check, checked({ slate, atMs (when a check that found the board as it stands, or drew the new one, began), newsReadMs } or { slate, waiting } or { slate, failed }) beside it, for
 * what must say how current it is (cash-time.js). A moved news stamp (the lineup read moved) is a fetch like a moved slate stamp (decideCheck, 12-02): the rows take the engine's Outs, and the full draw reads the news itself; while busy it waits for the next check. A slate that changed, or an override written, while the fetch was out is thrown away and the next check fetches again: an older
 * answer must never cover a newer saved number. A failure changes nothing on screen but the line. onBoxes(slate) (the app's box score check, box-note.js) starts after every
 * check's own work, whatever the stamp says, since a gap appears at 6 AM or is filled by hand with no new pull; it is not awaited (a slow answer never holds a refresh), one
 * runs at a time, and it should not throw (its own failure is an "unknown" answer); if it does, the line says so.
 * onMarks(slate) reads the slate whole, his marks and lineups with it, when they came over from his other computer (marksIn), and puts the stamp it read in place (baseline); marksHeld() keeps it
 * waiting while that would take something he has open away.
 * catchUp(stale) is a read for a finished build (panel-build.js): it runs while the panel is running, and respects only typing() (a form held, a press under way).
 */
export function createRefresher({
  api,
  name,
  busy,
  saves,
  apply,
  status,
  checked = () => {},
  onBoxes = null,
  onMarks = null,
  marksHeld = () => false,
  now = Date.now,
  typing = () => false,
  catchUpMs = CATCH_UP_MS,
}) {
  let lastStamp = null,
    lastNews = null,
    shownMarks = null, // marksIn of the stamp the page's marks and lineups were read at; null before the first load
    running = false,
    flight = null,
    boxing = null;
  const stampUrl = (slate) => `/api/slate/${encodeURIComponent(slate)}/pull-stamp`;
  /** One check, never rejecting; tick and catchUp share `running` so two reads of the slate are never out at once. */
  async function check(slate) {
    const asked = now();
    try {
      const { stamp, news = null, news_read_ms: newsReadMs = null } = await api(stampUrl(slate));
      if (slate !== name()) return;
      const act = decideCheck({ stamp, lastStamp, busy: busy(), news, lastNews }),
        marksCame = Boolean(onMarks) && shownMarks !== null && marksIn(stamp) !== shownMarks;
      if (act === "wait" || (marksCame && busy())) {
        status({ failed: null, waiting: true });
        checked({ slate, waiting: true });
        return;
      }
      if (marksCame && !marksHeld()) {
        // his marks and lineups came over from his other computer: the whole slate is read again, as if he had just opened it
        const before = shownMarks;
        shownMarks = marksIn(stamp);
        try {
          await onMarks(slate);
        } catch (e) {
          shownMarks = before; // not read: the next check finds them still to come
          throw e;
        }
        return;
      }
      if (act === "fetch") {
        const at = saves();
        const fresh = await api(`/api/slate/${encodeURIComponent(slate)}`);
        if (slate !== name()) return;
        if (at !== saves() || busy()) {
          status({ failed: null, waiting: true });
          checked({ slate, waiting: true });
          return;
        }
        const problem = freshProblem(fresh);
        if (problem) throw new Error(problem);
        apply(fresh); // a new slate also reads the lineup news again (the News tab, the S chips, the console's inputs), so the news stamp is taken with it
        lastStamp = stamp;
        lastNews = news; // only once it is on screen: a failed draw fetches again
      }
      status({ failed: null, ...(marksCame ? { waiting: true } : {}) }); // held back, they stay to come while the numbers go on being read
      checked({ slate, atMs: asked, newsReadMs });
    } catch (e) {
      if (slate === name()) {
        status({ failed: { ms: now(), reason: e.message } });
        checked({ slate, failed: true });
      }
    } finally {
      running = false;
      if (onBoxes && !boxing && slate === name()) {
        // after the stamp and slate work, never awaited, so a slow box answer cannot hold a refresh; one at a time
        boxing = Promise.resolve()
          .then(() => onBoxes(slate))
          .catch((e) => {
            if (slate === name())
              status({ failed: { ms: now(), reason: `the box score check failed (${e?.message ?? e})` } });
          })
          .finally(() => {
            boxing = null;
          });
      }
    }
  }
  /** `read` as a promise that gives up after catchUpMs, so a build waiting on it can never hang; a late answer is dropped, since nothing is applied after the wait. */
  function within(read) {
    let timer;
    const limit = new Promise((_, no) => {
      timer = setTimeout(() => no(new Error("the app took too long to answer")), catchUpMs);
    });
    return Promise.race([read, limit]).finally(() => clearTimeout(timer));
  }
  return {
    /**
     * Reads the slate again at once and draws it, for a build that scored figures the page does not show yet (the page's copy is older than the app's, and the stamp
     * that triggers a read had not moved). stale(): whether the page's rows still differ from what the build scored, asked again after any check in flight has been
     * waited out, since that check may have fixed it. The same protections as tick: never over a newer save, never for another slate, never an answer freshProblem refuses,
     * never beside another read. Unlike tick it runs while a build is on (that is the point), but not while he is typing in a box or a press is under way: the stamp is
     * forgotten then, so the next check reads the slate. At most one read, no loop. Resolves true when new rows were drawn; never rejects, a failure is on the status line.
     */
    async catchUp(stale) {
      if (flight) await flight;
      const slate = name();
      if (!slate || running || !stale()) return false;
      if (typing()) {
        lastStamp = null;
        return false;
      }
      running = true;
      try {
        const at = saves(),
          asked = now();
        // the stamp first, then the slate, as tick does: a pull landing between is fetched by the next check
        const {
          stamp,
          news = null,
          news_read_ms: newsReadMs = null,
          fresh,
        } = await within(
          (async () => ({
            ...(await api(stampUrl(slate))),
            fresh: await api(`/api/slate/${encodeURIComponent(slate)}`),
          }))(),
        );
        if (slate !== name()) return false;
        if (at !== saves() || typing()) {
          lastStamp = null; // the next check reads it again
          return false;
        }
        const problem = freshProblem(fresh);
        if (problem) throw new Error(problem);
        apply(fresh);
        lastStamp = stamp;
        lastNews = news;
        status({ failed: null });
        checked({ slate, atMs: asked, newsReadMs });
        return true;
      } catch (e) {
        if (slate === name()) {
          status({ failed: { ms: now(), reason: e.message } });
          checked({ slate, failed: true });
        }
        return false;
      } finally {
        running = false;
      }
    },
    /** The stamp as a slate starts loading, read before its figures so a pull landing in between is fetched by the next check. Null when unreadable: the next check fetches. */
    async baseline(slate) {
      const asked = now();
      try {
        const b = await api(stampUrl(slate));
        lastStamp = b.stamp;
        lastNews = b.news ?? null;
        shownMarks = marksIn(b.stamp);
        checked({ slate, atMs: asked, newsReadMs: b.news_read_ms ?? null });
      } catch (e) {
        lastStamp = null;
        lastNews = null;
        status({ failed: { ms: now(), reason: e.message } });
        checked({ slate, failed: true });
      }
    },
    async tick() {
      const slate = name();
      if (running || !slate) return;
      running = true;
      flight = check(slate);
      await flight;
      flight = null;
    },
  };
}
