// The lineup read of a slate (news/lineups/latest.json, written by tools/lineups_read.mjs) for the board's proposals bar. Pure file access under the
// data root. On the public site the shim's fs serves the copy baked at publish (site-src/bake.mjs, slates/<slate>/lineups-latest.json).
import fs from "../../site/shim/fs.js?v=fb2d0c339fe3";
import path from "../../site/shim/path.js?v=fb2d0c339fe3";
import { dataRoot, readSlateAsBuilt } from "./store.js?v=fb2d0c339fe3";
import { manOnTeam, manInLeague } from "../lib/on-team.js?v=fb2d0c339fe3";
import { nameKey } from "../lib/names.js?v=fb2d0c339fe3";
import { readLook } from "./lineup-look.js?v=fb2d0c339fe3";
import { warn } from "../../site/shim/log.js?v=fb2d0c339fe3";
import { throwIfCodeFault } from "../lib/bad-input.js?v=fb2d0c339fe3";
import { takenPart } from "../lib/file-looks.js?v=fb2d0c339fe3";
import { withCardStatus } from "../../news-claims.js?v=fb2d0c339fe3";
import { foundNames } from "../../news-facts.js?v=fb2d0c339fe3";
import { readOverrides, hisNumbers } from "./overrides.js?v=fb2d0c339fe3";
import { readScenarios, heldTeams } from "./scenarios.js?v=fb2d0c339fe3";
import { keyOf, outsOf } from "../../console-engine.js?v=fb2d0c339fe3";

/**
 * What the card-status step needs besides the read: the slate's men with TwoGun's status and when it last changed, and the men he typed a number on (a Doubtful card never zeroes them).
 * An unreadable part is left out, not guessed (the card then wins, as news-status.js says with no status time). `local` false (the site bake): only the committed slate file, no typed numbers.
 */
export const cardContext = (slate, local) =>
  local ? hisTyped(slate) : { players: [], typed: new Set(), problems: [] };

/** The men he typed on, remembering who was asked about and what it said: a reader asks only about the Doubtful, so an answer kept from it moves with those men alone (hisTyped). */
class AskedSet extends Set {
  asked = new Map();
  has(id) {
    const on = super.has(id);
    this.asked?.set(id, on);
    return on;
  }
}
function readHisTyped(slate) {
  const ctx = { players: [], typed: new AskedSet(), problems: [] };
  const problem = (text, extra = {}) => {
    ctx.problems.push(text);
    warn(`card status: ${text}`, { slate, ...extra });
  }; // G62: counted, logged and shown at the foot of the News tab
  // TwoGun's status and when it changed are never read (Adam 11-19, 4:18 PM ET): a card is judged against our own feeds only, so ctx.players stays empty
  try {
    const o = readOverrides(slate),
      sent = new Set(o.auto?.min ?? []);
    for (const id of [...hisNumbers(o).proj, ...Object.keys(o.min ?? {}).filter((i) => !sent.has(i))])
      ctx.typed.add(id); // a board number he typed, or a minutes number no send of news or the engine wrote
  } catch (e) {
    throwIfCodeFault(e);
    problem(`the overrides could not be read (${e.message?.slice(0, 80)}), so his typed numbers are not checked`);
  }
  try {
    // his console work on a team he has applied: minutes or DK/min he typed and men he marked S, on the scenario the team is on (Adam 11-13: a Doubtful man's typed minutes stand)
    const file = readScenarios(slate),
      held = heldTeams(file);
    for (const [team, rec] of Object.entries(file.teams ?? {})) {
      if (!held.has(team)) continue;
      const mine = (rec?.pins ?? {})[keyOf(outsOf(rec?.on ?? rec?.tonight ?? ""))] ?? {};
      for (const id of [
        ...Object.keys(mine.m ?? {}),
        ...Object.keys(mine.d ?? {}),
        ...Object.keys(mine.r ?? {}).filter((i) => mine.r[i] === "starter"),
      ])
        ctx.typed.add(String(id));
    }
  } catch (e) {
    throwIfCodeFault(e);
    problem(
      `the console work could not be read (${e.message?.slice(0, 80)}), so his typed minutes and S marks are not checked`,
    );
  }
  return ctx;
}
// A kept engine answer stands on what was asked of these men, not on the files, which every Console save of his rewrites (lib/file-looks.js takenPart): a number typed on a man no feed has Doubtful moves nothing here.
const hisTyped = takenPart(readHisTyped, {
  late: true,
  sign: (c) => JSON.stringify([[...c.typed.asked], c.problems]),
  stands: (c, sig) => {
    const [asked, problems] = JSON.parse(sig);
    return JSON.stringify(c.problems) === JSON.stringify(problems) && asked.every(([id, on]) => c.typed.has(id) === on);
  },
});

const listOf = (v) =>
  Array.isArray(v) ? v.filter((m) => m && typeof m === "object" && typeof m.name === "string") : [];
/** A source's rows by team, for a list that names each row's own. */
const byOwnTeam = (rows) => {
  const by = new Map();
  for (const m of rows) by.set(m.team, [...(by.get(m.team) ?? []), m]);
  return by;
};

/**
 * The lineup read with a DraftKings id on every row of a man of the slate: the read tied names to the board as it stood when it was made, so a man who joined the pool since (out-pool.js joinOutList,
 * Adam 11-19; a later pull), and every man of the NBA's Inactive lists and of the 5-minute check's finds, carries none, and the page cannot tell an odd spelling from another man. A row with no id is
 * tied to a man of its team through the one door to the resolver (lib/on-team.js), the other names of its own list standing against a near one; a man the slate names without a row (offBoard: [{ name,
 * team }]) is himself, never a near name's. A find gets `men`: { the name as written: his id }; one that names no team, through Monster's own rows of those names. Rows that already carry an id are never
 * changed. players: the slate's men. Returns a new read, or the argument itself when the slate has no men. Pure.
 */
export function withPoolIds(latest, players, offBoard = []) {
  const men = (players ?? []).filter(
    (p) => p?.dk_id != null && typeof p.name === "string" && typeof p.team === "string",
  );
  if (!men.length || !latest || typeof latest !== "object") return latest;
  const read = structuredClone(latest),
    byTeam = byOwnTeam(men),
    off = byOwnTeam(listOf(offBoard));
  /** name -> { id, how } for one list's names on a team. */
  const asker = (team, names) => {
    const mates = byTeam.get(team),
      gone = (off.get(team) ?? []).map((m) => m.name),
      rivals = [...names, ...gone];
    const without = new Set(gone.map(nameKey).filter((k) => !mates?.some((p) => nameKey(p.name) === k)));
    return (name) => {
      const r =
        mates && !without.has(nameKey(name))
          ? manOnTeam(mates, name, team, { idOf: (p) => String(p.dk_id), rivals })
          : null;
      return r?.hit ? { id: String(r.hit.dk_id), how: r.how } : null;
    };
  };
  const tie = (rows, team, idKey = "id") => {
    const ask = asker(
      team,
      rows.map((m) => m.name),
    );
    for (const m of rows) {
      const r = m[idKey] == null ? ask(m.name) : null;
      if (r) Object.assign(m, { [idKey]: r.id, match: r.how === "near" ? "near" : "exact" });
    }
  };
  for (const [team, block] of Object.entries(read.teams ?? {})) {
    if (!block || typeof block !== "object") continue;
    for (const b of Object.values(block))
      if (b && typeof b === "object") tie([...listOf(b.men), ...listOf(b.may_not_play), ...listOf(b.inactive)], team);
  }
  const news = listOf(read.monster_news?.out),
    cards = listOf(read.monster_news?.cards);
  for (const [team, rows] of byOwnTeam(news)) tie(rows, team);
  for (const [team, rows] of byOwnTeam(cards)) tie(rows, team, "dk_id");
  for (const key of ["statuses", "ended"])
    for (const [team, rows] of byOwnTeam(listOf(read.monster_news?.[key]))) tie(rows, team, "dk_id"); // the status list's squares: a man TwoGun had Out when the read was made still sits by his Doubtful
  const anyTeam = manInLeague(men.map((p) => ({ key: String(p.dk_id), name: p.name, team: p.team })));
  const noTeam = (name) => {
    const his = new Set(
      [...news.map((m) => [m.name, m.id]), ...cards.map((c) => [c.name, c.dk_id])]
        .filter(([n, id]) => n === name && id != null)
        .map(([, id]) => String(id)),
    );
    return his.size ? (his.size === 1 ? [...his][0] : null) : anyTeam({ name, team: null }).key;
  };
  for (const f of Array.isArray(read.found_by_check) ? read.found_by_check : []) {
    const names = foundNames(f?.text),
      ask = f?.team ? asker(f.team, names) : null;
    const ids = names.map((name) => [name, ask ? ask(name)?.id : noTeam(name)]).filter(([, id]) => id != null);
    if (ids.length) f.men = Object.fromEntries(ids);
  }
  return read;
}

/** The copy of the lineup read kept before lock (news/lineups/prelock.json), marked prelock_copy, when it is from before `asOfMs`; null when there is none, it is later, or it cannot be read (logged). */
function prelockAsOf(dir, asOfMs) {
  let doc;
  try {
    doc = JSON.parse(fs.readFileSync(path.join(dir, "prelock.json"), "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT")
      warn("lineup read: the copy kept before lock could not be read", { dir, error: e.message });
    return null;
  }
  return doc && typeof doc === "object" && Date.parse(doc.generated_at ?? "") < asOfMs
    ? { ...doc, prelock_copy: true }
    : null;
}

/**
 * { state: "ok", latest } , { state: "missing" } when this slate has no read yet, or { state: "unreadable", why } for a damaged file (never an empty answer).
 * `cards` false: the read as saved, with no card-status step (the site bake publishes it untransformed; the browser runs the step on the baked read).
 * `asOfMs` (a back-test's moment, R5): when latest.json was written at or after it, the copy kept before lock (prelock.json, tools/lineups_read.mjs keepPrelock) is read instead if it is from before that
 * moment, marked `prelock_copy`; otherwise latest.json is answered and the caller judges its time.
 */
export function readNewsLineups(slate, { look: withLook = true, cards = true, cardCtx = null, asOfMs = null } = {}) {
  const dir = path.join(dataRoot(), "slates", slate, "news", "lineups"),
    file = path.join(dir, "latest.json");
  if (!fs.existsSync(file)) return { state: "missing" };
  try {
    let latest = JSON.parse(fs.readFileSync(file, "utf8"));
    if (Number.isFinite(asOfMs) && !(Date.parse(latest?.generated_at ?? "") < asOfMs))
      latest = prelockAsOf(dir, asOfMs) ?? latest;
    if (
      latest === null ||
      typeof latest !== "object" ||
      latest.teams === null ||
      typeof latest.teams !== "object" ||
      Array.isArray(latest.teams)
    )
      return { state: "unreadable", why: "latest.json has no teams" };
    // The 5-minute lineup check's own finds file rides along as latest.found_by_check (server/pullnow/lineup-sync.js owns it), so a pull rewriting latest.json never loses them; a damaged file is said, not hidden (G62).
    try {
      const f = JSON.parse(fs.readFileSync(path.join(dataRoot(), "slates", slate, "lineup-finds.json"), "utf8"));
      if (Array.isArray(f?.finds)) {
        latest.found_by_check = f.finds;
        if (f.last_check) latest.last_check = f.last_check;
      } else latest.found_unreadable = "lineup-finds.json has no finds list";
    } catch (e) {
      if (e.code !== "ENOENT") latest.found_unreadable = `lineup-finds.json could not be read (${e.name})`;
    }
    let built = null,
      poolProblem = null;
    try {
      built = readSlateAsBuilt(slate);
    } catch (e) {
      throwIfCodeFault(e);
      poolProblem = `the slate file could not be read (${e.name}), so its men who joined after the lineup read was made are not tied to it`;
      warn(`lineup read: ${poolProblem}`, { slate });
    } // G62: said at the foot of the News tab
    latest = withPoolIds(latest, built?.players, built?.out_pool?.unbuildable);
    const look = withLook && !latest.prelock_copy ? readLook(slate, dataRoot()) : {}; // the copy kept before lock takes no later look
    if (Object.keys(look).length || latest.look === undefined) latest.look = look; // the site has no cache file: the look baked into the copy stands
    // the last look at each page (cache, git-ignored): a source is fresh by the later of its read and its look (lineup-proposals.js freshnessOf)
    if (!cards) return { state: "ok", latest };
    const ctx = cardCtx ?? cardContext(slate, withLook),
      out = withCardStatus(latest, ctx); // Doubtful card = Out claim, newer IN card drops an older Out claim (news-claims.js)
    if (ctx.problems.length || poolProblem)
      out.card_status_problems = [...ctx.problems, ...(poolProblem ? [poolProblem] : [])];
    return { state: "ok", latest: out };
  } catch (e) {
    throwIfCodeFault(e); // a file that cannot be read or parsed is unreadable, named; a fault in our code stops the read, never reads as no lineup news (lib/bad-input.js)
    return { state: "unreadable", why: `latest.json could not be read (${e.name})` };
  }
}
