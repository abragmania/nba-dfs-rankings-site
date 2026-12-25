// The change log's door on the app's own writes (server/slate/change-log.js): which POST moves a man's projection inputs, who made it and in what words. server.js wraps each answer's end:
// a POST that answered 200 on one of these routes is logged on the turn after its answer is written, from the body readJson kept (http-helpers.js); on a slate with no state yet the board is read
// just before the handler runs, so his first change is logged too. The app wires it through makeServer's changeLog; the public site puts the same door on its own answers with
// its own door, logging into the visitor's browser (site-src/static-api.js siteDoor); the tests that do not ask for it log nothing.
import { listSlates, SLATE_NAME } from "./store.js?v=cfeaf5e45cf6";
import { recordBoard, snapshotIfNew } from "./change-log.js?v=cfeaf5e45cf6";
import { warn } from "../../site/shim/log.js?v=cfeaf5e45cf6";

const MODE = (b) => (b?.mode === "Cash" || b?.mode === "GPP" ? ` (${b.mode})` : "");
const val = (v) =>
  v === null || v === undefined
    ? null
    : typeof v === "number"
      ? String(Math.round(v * 100) / 100)
      : String(v).slice(0, 40);
const ids = (sec) => (sec && typeof sec === "object" && !Array.isArray(sec) ? Object.entries(sec) : []);

/** The board overrides route's words per man: a typed projection, a thumb per mode, ownership, a reset. Pure. */
function overridesWriter(b) {
  if (Array.isArray(b?.leaving)) return leavingWriter(b.leaving);
  if (b?.resetAll === true)
    return { by: "you", why: `you reset every board override${MODE(b)}`, allBy: true, teams: null };
  if (typeof b?.reset === "string")
    return {
      by: "you",
      why: `you reset his board overrides${MODE(b)}`,
      subjects: new Map([[b.reset, { kinds: ["projection"] }]]),
    };
  const subjects = new Map();
  // kinds: the logged moves his words can explain; a typed ownership moves no logged figure, so a minutes or projection move on him is another cause's (change-log.js diffFigures)
  for (const [id, v] of ids(b?.proj))
    subjects.set(id, {
      kinds: ["projection"],
      why: v === null ? "you cleared his typed projection" : `you typed his projection ${val(v)}`,
    });
  for (const [id, v] of ids(b?.bump))
    subjects.set(id, {
      kinds: ["projection"],
      kind: "thumb",
      why:
        v === null || v === 0
          ? `you took his thumb off${MODE(b)}`
          : `you set his thumb to ${v > 0 ? "+" : ""}${val(v)}${MODE(b)}`,
    });
  for (const [id, v] of ids(b?.own))
    if (!subjects.has(id))
      subjects.set(id, {
        kinds: [],
        why: v === null ? "you cleared his typed ownership" : `you typed his ownership ${val(v)}`,
      });
  return subjects.size ? { by: "you", why: "your board override", subjects } : null;
}

/** The words for the changes a closing page sent together (server.js leavingOverrides): each man's last one; a reset of them all speaks for every man no later change names. Pure. */
function leavingWriter(bodies) {
  const each = bodies.map((b) => (Array.isArray(b?.leaving) ? null : overridesWriter(b))).filter(Boolean);
  if (!each.length) return null;
  const all = each.findLast((w) => w.allBy),
    subjects = new Map();
  for (const w of each) for (const [id, s] of w.subjects ?? []) subjects.set(id, { why: w.why, ...s });
  return all ? { ...all, subjects } : { by: "you", why: "your board override", subjects };
}

const MINUTES_ACTION = {
  out: () => "you marked him Out on the Minutes page",
  in: () => "you put him back In on the Minutes page",
  minutes: (b) => (b.value === null ? "you cleared his typed minutes" : `you typed his minutes ${val(b.value)}`),
  rate: (b) => (b.value === null ? "you cleared his typed DK/min" : `you typed his DK/min ${val(b.value)}`),
  undo: () => "you undid a Minutes-page mark",
  undo_last: () => "you undid your last Minutes-page change",
  reset: (b, t) => `you reset ${t}'s chart`,
  depth: (b, t) => `your depth-chart move on ${t}`,
  role: (b, t) => `your role marks on ${t}`,
};
/** The Minutes page's edits (minutes/route.js): who he named and what he did. Pure. */
function minutesWriter(b, team) {
  const words = MINUTES_ACTION[b?.action];
  if (!words) return null;
  const keys =
    b.action === "role" && Array.isArray(b.marks)
      ? new Map(b.marks.filter((m) => typeof m?.key === "string").map((m) => [m.key, {}]))
      : new Map(); // his marked men, by chart key; the page sends his whole list, and a mark that did not move logs nothing
  return {
    by: "you",
    why: words(b, team),
    teams: [team],
    subjects: typeof b.id === "string" ? new Map([[b.id, {}]]) : new Map(),
    keys,
  };
}
/** His standing overrides on the Minutes page (overrides/route.js): a man named by his chart key. Pure. */
function standingWriter(b, team) {
  const f = typeof b?.field === "string" ? b.field.replace("_", " ") : "override";
  const why =
    b?.action === "set"
      ? `you set his standing ${f} to ${val(b.value)}`
      : b?.action === "clear"
        ? `you cleared his standing ${f}`
        : b?.action === "clear_all"
          ? `you cleared ${team}'s standing overrides`
          : b?.action === "set_aside"
            ? `you set aside ${team}'s damaged standing overrides file`
            : null;
  if (!why) return null;
  return { by: "you", why, teams: [team], keys: typeof b.id === "string" ? new Map([[b.id, {}]]) : new Map() };
}

const FROM_WORDS = {
  board: "the Player list or a player card's Min box",
  card: "a player card",
  console: "the Console",
  auto: null, // said alone as the automatic send; beside a change of his, his change names the send
};
/**
 * The words for a Console send by where its changes were made (the page's `from`, console-auto.js; walkthrough 12-24: a card's minutes press read "your Console send"): "your change on a player card",
 * "your changes on the Console and a player card". A body with no readable `from` (an older page) keeps the old words. Pure.
 */
export function sendWords(b) {
  const from = Array.isArray(b?.from) ? [...new Set(b.from.filter((f) => Object.hasOwn(FROM_WORDS, f)))] : [];
  if (!from.length)
    return b?.auto === true ? "Console send (automatic: a load, a pull or the lineup bar's news)" : "your Console send";
  if (from.length === 1 && from[0] === "auto")
    return "Console send (automatic: a load, a pull or the lineup bar's news)";
  const order = ["console", "card", "board"].filter((f) => from.includes(f)).map((f) => FROM_WORDS[f]);
  const list = order.length > 1 ? `${order.slice(0, -1).join(", ")} and ${order.at(-1)}` : order[0];
  return `your ${order.length > 1 ? "changes" : "change"} on ${list}`;
}
/** The Log's By for a Console send: "you" when every change it carries was made on the Player list or a player card, "console" otherwise (the Console's own, an automatic one, or an older page). Pure. */
export function sendBy(b) {
  const from = Array.isArray(b?.from) ? b.from : [];
  return from.length && from.every((f) => f === "board" || f === "card") ? "you" : "console";
}

const ROUTES = [
  [/^\/api\/slate\/([^/]+)\/overrides$/, (b) => overridesWriter(b)],
  [
    /^\/api\/slate\/([^/]+)\/console\/apply$/,
    (b) =>
      b?.preview === true
        ? null
        : {
            by: sendBy(b),
            why: sendWords(b),
            allBy: true,
            teams: Array.isArray(b?.teams) ? b.teams : null,
          },
  ], // a send with no "teams" plans every team (console-apply.js checkTeams)
  [
    // his saved Console work: in the app the server sends the team to the board before this answer (console-route.js sendSaved), so the move is his save's, logged here by where he made it
    // (walkthrough 12-24); on the public site the save moves nothing and the send that follows is logged above. A save no click of his made is the send's to name.
    /^\/api\/slate\/([^/]+)\/scenarios$/,
    (b) =>
      b?.auto === true
        ? null
        : { by: sendBy(b), why: sendWords(b), allBy: true, teams: typeof b?.team === "string" ? [b.team] : null },
  ],
  [
    /^\/api\/slate\/([^/]+)\/console\/reverse$/,
    (b) =>
      b?.preview === true
        ? null
        : { by: "console", why: "your Console reverse (what the last send set is put back)", allBy: true, teams: null },
  ],
  [
    /^\/api\/slate\/([^/]+)\/resend$/,
    () => ({ by: "console", why: "held Console numbers re-sent on the new pull", allBy: true, teams: null }),
  ],
  [
    /^\/api\/slate\/([^/]+)\/whatifs(\/arm|\/delete)?$/,
    (b, m) => ({
      by: "you",
      why:
        m[2] === "/delete"
          ? "Scenario tab: you deleted a what-if"
          : m[2] === "/arm"
            ? `Scenario tab: you ${b?.armed === false ? "disarmed" : "armed"} a what-if`
            : "Scenario tab: you saved a what-if",
      teams: typeof b?.team === "string" ? [b.team] : null,
    }),
  ],
  [/^\/api\/minutes\/([^/]+)\/team\/([A-Z]{2,4})$/, (b, m) => minutesWriter(b, m[2])],
  [/^\/api\/minutes-overrides\/([^/]+)\/team\/([A-Z]{2,4})$/, (b, m) => standingWriter(b, m[2])],
  [
    /^\/api\/minutes\/([^/]+)\/snapshot$/,
    (b) =>
      b?.action === "set_aside" ? { by: "you", why: "you set aside the damaged minutes snapshot", teams: null } : null,
  ],
];
/** Routes with no slate in the path: they move the newest slate's board (the one on show tonight), as the source setting does. [pattern, (body, match) -> writer]. */
const NEWEST = [
  [
    /^\/api\/minutes\/settings$/,
    (b) =>
      typeof b?.projection === "string"
        ? {
            by: "you",
            why: `you set the projection source to ${b.projection === "ours" ? "ours" : "TwoGun's"}`,
            allBy: true,
            teams: null,
          }
        : null,
  ],
  [/^\/api\/depth\/([A-Z]{2,4})$/, (b, m) => ({ by: "you", why: `you saved ${m[1]}'s depth chart`, teams: [m[1]] })],
];
const newestSlate = () => listSlates()[0]?.slate ?? null;

/** The slate a writer's path moves, before its body is read (the door's first-record snapshot), or null. Never throws. */
export function slateOfPath(pathname, decode = decodeURIComponent) {
  try {
    if (NEWEST.some(([re]) => re.test(pathname))) return newestSlate();
    for (const [re] of ROUTES) {
      const m = re.exec(pathname);
      if (m) {
        const s = decode(m[1]);
        return SLATE_NAME.test(s) ? s : null;
      }
    } // before the handler's own name check: an odd name reads nothing
  } catch (e) {
    warn("change log: the slate of a write could not be told", { path: pathname, error: e.message });
  }
  return null;
}

/** Who made a POST that answered 200, and in what words: { slate, by, why, subjects?, keys?, teams?, allBy? }, or null for a route that moves no projection. decode: the path segment decoder. Pure but for the slate list on the newest-slate routes. */
export function writerOf(pathname, body, decode = decodeURIComponent) {
  for (const [re, make] of NEWEST) {
    const m = re.exec(pathname);
    if (!m) continue;
    const w = make(body ?? {}, m),
      slate = w ? newestSlate() : null;
    return w && slate ? { slate, ...w } : null;
  }
  for (const [re, make] of ROUTES) {
    const m = re.exec(pathname);
    if (!m) continue;
    const w = make(body ?? {}, m);
    return w ? { slate: decode(m[1]), ...w } : null;
  }
  return null;
}

const answered = new Set(); // writers answered 200 and not yet logged

/**
 * The door on a POST to a writer's route. rec: { snapshot(slate) -> figures or null (the board before the write, for a slate with no state yet), record(slate, w, before) }. res.end is wrapped once: the
 * first end answers, and only a 200 is logged, on the next turn (setImmediate), so the answer never waits on the engine; a second end is passed through and logs nothing. Never throws into the answer.
 */
export function watchWrite(req, res, pathname, rec, defer = setImmediate) {
  if (req.method !== "POST" || ![...ROUTES, ...NEWEST].some(([re]) => re.test(pathname))) return;
  const slate = slateOfPath(pathname),
    before = slate ? (rec.snapshot?.(slate) ?? null) : null;
  const end = res.end.bind(res);
  let done = false;
  res.end = (...args) => {
    const out = end(...args);
    if (done) return out;
    done = true;
    if (res.statusCode !== 200) return out;
    // answered at once, logged a turn later: a write answered meanwhile is in the board this record reads, so it is named to this record as pending, to be given its own cause, not this one's
    let w = null;
    try {
      w = writerOf(pathname, req.jsonBody ?? null);
    } catch (e) {
      warn("change log: a write's words could not be made", { path: pathname, error: e.message });
    }
    if (w) answered.add(w);
    defer(() => {
      try {
        if (w)
          rec.record(
            w.slate,
            { ...w, pending: [...answered].filter((o) => o !== w && o.slate === w.slate) },
            w.slate === slate ? before : null,
          );
      } catch (e) {
        warn("change log: a write could not be logged (the save itself stands)", { path: pathname, error: e.message });
      } finally {
        answered.delete(w);
      }
    });
    return out;
  };
}

/** The app's door (server.js): ourPlayers(slate, data) -> the engine's figures read only; now() the server's clock. The snapshot and the record both read the board as the Player list builds it. */
export const boardDoor = ({ ourPlayers, now }) => ({
  snapshot: (slate) => snapshotIfNew(slate, ourPlayers),
  record: (slate, w, before) => recordBoard(slate, w, { ourPlayers, nowMs: now(), before }),
});
