// Lineup proposals (Adam, 11-06): what the news sources say against what the console shows for Tonight. Pure ES module shared by the page and
// the tests; it reads nothing and applies nothing. Input is news/lineups/latest.json (tools/lineups_read.mjs), the slate's players (names and
// TwoGun's minutes), `view`, the console's Tonight scenario { <team>: { roles: { id: role }, outs: [id], min: { id: minutes on screen } } } and `nowMs`.
// Without a view nothing is proposed: whether a man starts or plays comes only from the console. view[team].marks are his own marks; the rule for them is under Applying below.
//   "out"     a man Out by Monster's player news, Monster's lineup page, RotoWire or RotoGrinders, whom the console still has playing (minutes above 0).
//   "starter" the men at least two lineup sources list in the five (both when only two are read), or one source lists with its lineup Confirmed / Verified, or
//             the five two or more confirmed pages agree on, whom the console does not
//             start: ONE proposal for the team, its action `setStarters` naming every man to start and every console starter the sources' five leaves
//             out (who replaces whom is not decided here; the five that results is).
// Rows that are not proposals (kind "conflict", "unmatched" or "unknown", Dismiss only): the sources disagree about a team (confirmed fives that
// differ and no two of them agree, or a man Out in one feed and in another's five); a man in a used five has no id on the slate; a man in a used five has a status that was
// not recognised; the console's starters left out of the five and the men to start do not match in number.
// Applying: there is no Apply button. isAuto says which proposals apply themselves (an Out; a start only from confirmed lineups) and autoPlan which of those are new; the rest are words only.
// The rule on his marks (Adam, 11-09): a man a source rules Out goes Out over his typed minutes, typed DK/min and S, and the note says what it overrode; only a man he put back in himself gets no Out.
// A start never overrides a mark: no start for a man he benched, none on a team where a man he marked S is not in the sources' five, none that benches a man he typed numbers for.
// His Starter, Bench+ and Bench marks carry their time (view marks.standing), and the newer of the mark and the five wins: one made before the sources' five was read (fiveSinceMs) gives way to it.
// A proposal built from a name matched only nearly (match "near") on an Out has `nearApply` (no Apply); when the read is over 90 minutes old, or
// of unknown age, every proposal has `noApply` and `stale` says so.
import { wholeText } from "./board-util.js?v=cfa9f2fc1dde";
export { makeProposals } from "./lineup-make.js?v=cfa9f2fc1dde";
/** A source's words on a man are cut to this many characters, so no proposal grows past what the saved record holds. */
const DETAIL_MAX = 160;
/** The lineup pages, in the order they are named and the order that breaks a tie (Monster first). One copy; the other modules import it. */
export const LINEUP_KEYS = Object.freeze(["monster", "rotowire", "rotogrinders"]);
/** The pages' names as shown (R-audit item 6: one copy; engine, inputs, lineup-sync and board-marks import it); nba: the NBA's official lineups file, not a page (OFFICIAL_KEY). */
export const LINEUP_LABEL = Object.freeze({
  monster: "Monster",
  rotowire: "RotoWire",
  rotogrinders: "RotoGrinders",
  nba: "NBA official",
});
/**
 * The NBA's own lineups file (Adam 9:05 AM 12-07, official lineups at once; tools/lineups_nba.mjs): never one of the pages (LINEUP_KEYS) and never in their vote. A team's CONFIRMED official five decides
 * that team's five ahead of the pages (it is the league's own list): the pages' Outs on its men are set aside, its Inactive men are Out, and no page disputes either. An Expected official five has no
 * vote and changes nothing. It has no age limit: it is read every minute up to the team's tip and its block is never written after the tip, so its saved block is the list as it last stood.
 */
export const OFFICIAL_KEY = "nba";
/** A team's usable Confirmed official block, or null. */
export const officialConfirmed = (block) => {
  const b = block?.[OFFICIAL_KEY];
  return b?.state === "ok" && b.confirmed === true && Array.isArray(b.men) && b.men.length === 5 ? b : null;
};
/** Pages whose "confirmed" mark only backs another page (RotoGrinders, 11-11): left only on the start proposals' auto-apply (isAuto, a lone RotoGrinders start is never made by itself); every five, chip and rank counts its confirmed five like any other (confirmedVote, Adam 7:11 PM 12-23). */
export const BACKS_ONLY = Object.freeze(["rotogrinders"]);
/** Pages that carry no injury statuses: their five says nothing about who is Out, so it never counts against an Out claim. */
export const NO_STATUS = Object.freeze(["rotogrinders"]);
/** Lineup-man status words that carry no injury flag: a man with one counts as a man with none (never Out, doubtful, a clash or an injury chip). */
export const NO_FLAG_WORDS = Object.freeze(["Starting", "Playing", "Note", "Off injury report"]);
export const ORDER = ["nba", "monster", "monster_news", "rotowire", "rotogrinders"]; // the order sources are named in (the league's own list first)
export const LABEL = { ...LINEUP_LABEL, monster_news: "Monster" };
export const STALE_MIN = 90;
/** The lineup pages that must agree before their five, or a man in it, counts. */
export const PAGES_AGREE = 2;
const msOf = (iso) => {
  const t = Date.parse(iso ?? "");
  return Number.isNaN(t) ? null : t;
};
/** The ET clock time of a read, for "kept from <source>'s <time> read". */
export const etTime = (ms) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }).format(
    new Date(ms),
  );
/**
 * Each source judged on its own (Adam 11-13): { monster|rotowire|rotogrinders|monster_news: { fresh, readMs (its last good read at or before nowMs: the latest of latest.json's fetched time and the ok looks), ageMin } }.
 * A look is latest.look[key] = { at, ok, ok_at, history: [ok look times, oldest first] } (server/slate/lineup-look.js); only ok looks count, so a failed one refreshes nothing, and the newest one at or before nowMs is taken, so a replay between two looks sees the earlier.
 * A time later than nowMs is ignored, never a negative age. A source whose latest.json entry is not ok counts through its last_good_at and its looks. A fixture with no sources entry falls back to generated_at.
 */
export function freshnessOf(latest, nowMs) {
  const out = {},
    gen = msOf(latest?.generated_at);
  const upTo = (t) => (t !== null && t <= nowMs ? t : null);
  for (const key of [...LINEUP_KEYS, "monster_news"]) {
    const e = key === "monster_news" ? latest?.monster_news : latest?.sources?.[key];
    if (key === "monster_news" && !e) continue;
    const times = [];
    if (e === undefined) times.push(upTo(gen));
    else if (e && (e.status === undefined || e.status === "ok")) times.push(upTo(msOf(e.fetched_at) ?? gen));
    else if (e?.last_good_at) times.push(upTo(msOf(e.last_good_at))); // a failed read's source keeps its blocks from its last good read (tools/lineups_read.mjs carryFailed)
    const lk = latest?.look?.[key];
    if (lk) {
      const hist = Array.isArray(lk.history) ? lk.history.map(msOf) : [];
      times.push(...hist.map(upTo), upTo(msOf(lk.ok_at) ?? (lk.ok === true ? msOf(lk.at) : null)));
    }
    const readMs = Math.max(-Infinity, ...times.filter((t) => t !== null));
    const known = Number.isFinite(readMs);
    out[key] = {
      fresh: known && (nowMs - readMs) / 60000 <= STALE_MIN,
      readMs: known ? readMs : null,
      ageMin: known ? Math.round((nowMs - readMs) / 60000) : null,
    };
  }
  return out;
}
/** latest with its per-source freshness at nowMs attached (latest.freshness, and the moment as freshness_now); claimsFor, the vote and fiveFor read it. */
export const withFreshness = (latest, nowMs) =>
  latest && typeof latest === "object"
    ? { ...latest, freshness: freshnessOf(latest, nowMs), freshness_now: nowMs }
    : latest;
/** The read with its freshness: as it is when it already carries one, else worked out at nowMs. */
export const ensureFreshness = (latest, nowMs) => (latest?.freshness ? latest : withFreshness(latest, nowMs));
/** A latest that carries its freshness: the one it has, else worked out at its own moment, else now (a direct caller that passed a raw read). */
const fresh0 = (latest) => (latest?.freshness ? latest : withFreshness(latest, Date.now()));
/** Whether a source is fresh in this read. */
export const isFresh = (latest, key) => fresh0(latest)?.freshness?.[key]?.fresh !== false;
/**
 * Whether one team's block of a source is fresh: its source is, and a block carried alone (check_failed on the block, the page gave no usable five for that team) is judged by its own last_good_at, never by the source's look.
 * A block marked at the same moment as its source (a whole-source carry: carryAndMark, carryFailed) is judged by the source's freshness, looks included.
 */
export function blockFresh(latest, key, b) {
  const l = fresh0(latest);
  if (l?.freshness?.[key]?.fresh === false) return false;
  if (!b?.check_failed) return true;
  if (b.check_failed.at !== undefined && b.check_failed.at === l.sources?.[key]?.check_failed?.at) return true;
  const at = msOf(b.last_good_at);
  return at !== null && ((l.freshness_now ?? Date.now()) - at) / 60000 <= STALE_MIN;
}
/** The time (ms) a source's block was last read well: a block carried alone by its own last_good_at, else the source's. Null when unknown. */
export function keptMs(latest, key, b = null) {
  const l = fresh0(latest),
    f = l?.freshness?.[key];
  const alone =
    b?.check_failed &&
    msOf(b.last_good_at) !== null &&
    !(b.check_failed.at !== undefined && b.check_failed.at === l.sources?.[key]?.check_failed?.at);
  return alone ? msOf(b.last_good_at) : (f?.readMs ?? null);
}
/** The words for an Out kept from a source that is no longer fresh, or null. */
export const keptWords = (latest, key, b = null) => {
  const l = fresh0(latest),
    f = l?.freshness?.[key];
  if (f && f.fresh !== false && !(b && !blockFresh(l, key, b))) return null;
  const ms = keptMs(l, key, b);
  return `kept from ${LABEL[key]}'s ${ms == null ? "last (time unknown)" : etTime(ms)} read`;
};
/**
 * The whole-read age test: null while any lineup source is fresh, else { ageMin } of the newest source read (null when unknown). A stale source drops only its own part (freshnessOf); the whole read is
 * stale only when every lineup source is. Used by the bar's line, the news page and the checks that need some fresh source at all.
 */
export function staleOf(latest, nowMs) {
  const present = LINEUP_KEYS.filter((k) => latest?.sources?.[k] !== undefined || latest?.look?.[k]);
  if (!present.length) {
    const gen = Date.parse(latest?.generated_at ?? "");
    return Number.isNaN(gen) || (nowMs - gen) / 60000 > STALE_MIN
      ? { ageMin: Number.isNaN(gen) ? null : Math.round((nowMs - gen) / 60000) }
      : null;
  }
  const f = freshnessOf(latest, nowMs);
  if (present.some((k) => f[k].fresh)) return null;
  const ages = present.map((k) => f[k].ageMin).filter((a) => a !== null);
  return { ageMin: ages.length ? Math.min(...ages) : null };
}
export const isNum = (v) => typeof v === "number" && Number.isFinite(v);
export const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
/** A source's block for a team that can be used: it says ok and carries a men list. A block without one counts as missing. */
const okBlock = (b) => b?.state === "ok" && Array.isArray(b.men);
/** TwoGun's own minutes for a man: a board row carries his typed minutes in `minutes` and TwoGun's in `base_minutes`. */
export const tgMin = (p) =>
  p && "tg_minutes" in p ? p.tg_minutes : p && "base_minutes" in p ? p.base_minutes : p?.minutes; // tg_minutes: the row carries our minutes (proj_source "ours") // a typed row carries his number in minutes and TwoGun's in base_minutes, null when TwoGun gave none: never his number as TwoGun's (player-table.js minOtherOf reads it the same way)
/** A short stable hash (djb2, base 36): a start proposal's id is the sources' five alone, so a changed five is new news and the same five from another source is not (Adam, 11-07). */
export const hashOf = (text) => {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
};
export const mins = (v) => wholeText(v) ?? "—"; // nearest whole minute (Adam 5:49 PM 12-14)

export const sourceTime = (latest, key) =>
  (key === "monster_news" ? latest.monster_news?.fetched_at : latest.sources?.[key]?.fetched_at) ?? null;
export const labelsOf = (sources) => [...new Set(sources.map((s) => LABEL[s.key]))].join(" + ");
export const unknownStatus = (m) => String(m.status ?? "").startsWith("UNKNOWN");
/** An unrecognised status as words only: "UNKNOWN(Q #123456 Questionable)" becomes "Q Questionable"; a colour code is never shown. */
export const statusWords = (s) =>
  String(s ?? "")
    .replace(/^UNKNOWN\((.*)\)$/, "$1")
    .replace(/\s*#[0-9A-Fa-f]{3,8}\b/g, "")
    .replace(/\s+/g, " ")
    .trim() || "unreadable";

/**
 * The Out claims and the in-five claims on one team, by man id: { out: Map(id -> [claim]), five: Map(id -> [claim]), dropped }. A claim is { key, at, lineup, detail, name, near, held }; held marks an Out kept from a source (or a team block)
 * that is no longer fresh. A held Out stands only while no fresh status-bearing source (not RotoGrinders: NO_STATUS) lists the man in its five, projected or confirmed; one that does is set aside and listed in dropped: [{ id, key, by: [sources], name }], never a clash or a proposal.
 */
export function claimsFor(latestIn, team, skip = new Set()) {
  const latest = fresh0(latestIn);
  const out = new Map(),
    five = new Map(),
    dropped = [];
  const add = (map, m, claim) => {
    if (m.id != null) map.set(m.id, [...(map.get(m.id) ?? []), { ...claim, name: m.name, near: m.match === "near" }]);
  };
  const block = latest.teams?.[team] ?? {};
  for (const key of LINEUP_KEYS) {
    const b = block[key];
    if (skip.has(key) || !okBlock(b)) continue;
    const at = sourceTime(latest, key),
      lineup = b.confirmed ? "confirmed" : "projected",
      held = !blockFresh(latest, key, b); // a source no longer fresh keeps its Outs, never its five
    for (const m of b.men) {
      if (m.status !== "Out" && held) continue;
      add(m.status === "Out" ? out : five, m, {
        key,
        at,
        lineup,
        held,
        detail: m.status === "Out" ? `${String(m.flag ?? "Out").slice(0, DETAIL_MAX)} in its five` : null,
      });
    }
    for (const m of Array.isArray(b.may_not_play) ? b.may_not_play : [])
      if (m.status === "Out")
        add(out, m, {
          key,
          at,
          lineup: null,
          held,
          detail: `${String(m.flag ?? "Out").slice(0, DETAIL_MAX)} on MAY NOT PLAY`,
        });
  }
  const news = latest.monster_news; // a news read that failed or expired keeps its last good Out list (last_good_at, tools/lineups_read.mjs carryFailed)
  if (news && (news.status === "ok" || (news.last_good_at && Array.isArray(news.out))))
    for (const m of Array.isArray(news.out) ? news.out : [])
      if (m.team === team)
        add(out, m, {
          key: "monster_news",
          at: news.last_good_at ?? news.fetched_at ?? null,
          lineup: null,
          held: !isFresh(latest, "monster_news"),
          detail: String(m.detail ?? "Out").slice(0, DETAIL_MAX),
        });
  // The NBA's Confirmed five (Adam 9:05 AM 12-07, official lineups at once): its Inactive men are Out, its five are in the five, and a page's Out on one of its five is set aside (dropped, by "nba")
  const off = skip.has(OFFICIAL_KEY) ? null : officialConfirmed(block),
    offAt = off ? (off.confirmed_at ?? latest.sources?.[OFFICIAL_KEY]?.fetched_at ?? null) : null;
  if (off) {
    for (const m of Array.isArray(off.inactive) ? off.inactive : [])
      add(out, m, {
        key: OFFICIAL_KEY,
        at: offAt,
        lineup: "confirmed",
        held: false,
        detail: "Inactive on the NBA's official lineup",
      });
    for (const m of off.men)
      add(five, m, { key: OFFICIAL_KEY, at: offAt, lineup: "confirmed", held: false, detail: null });
  }
  const offFive = new Set(off ? off.men.map((m) => m.id).filter((id) => id != null) : []);
  for (const [id, cl] of out) {
    if (offFive.has(id)) {
      for (const c of cl) dropped.push({ id, key: c.key, by: [OFFICIAL_KEY], name: c.name });
      out.delete(id);
      continue;
    } // the league's own five: no page's Out stands against it
    const by = (five.get(id) ?? []).filter((c) => !NO_STATUS.includes(c.key)).map((c) => c.key);
    const keep = by.length ? cl.filter((c) => !c.held) : cl;
    if (by.length)
      for (const c of cl.filter((x) => x.held)) dropped.push({ id, key: c.key, by: [...new Set(by)], name: c.name });
    if (keep.length) out.set(id, keep);
    else out.delete(id);
  }
  return { out, five, dropped };
}

/**
 * Whether a page's five claim (f) contradicts the Out claims on the same man (outs): another feed's, on a page that carries statuses. Nothing on a page contradicts a fresh Out from Basketball Monster,
 * on its news or on its lineup page, matched by his exact name (Adam 11:41 AM 12-21, trust Monster; the lineup page counted the same 8:33 AM 12-24, question M-106): over 33 nights none of the 87 men a
 * projected five still listed played, nor the 2 a confirmed one did. Its Doubtful is weaker: a confirmed five contradicts that. The league's own confirmed five has already removed the claim (claimsFor). Pure.
 */
const MONSTER_KEYS = ["monster_news", "monster"];
export const contradictsOut = (f, outs) =>
  !NO_STATUS.includes(f.key) &&
  outs.some((o) => o.key !== f.key) &&
  !outs.some(
    (o) =>
      MONSTER_KEYS.includes(o.key) &&
      !o.held &&
      !o.near &&
      !(f.lineup === "confirmed" && /^Doubtful\b/.test(o.detail ?? "")),
  );

/** Two feeds disagree about a man when one has him Out and a different feed lists him in its five (contradictsOut). */
export function outVsFive(claims) {
  const rows = [];
  for (const [id, outs] of claims.out) {
    if (outs.some((o) => o.key === OFFICIAL_KEY)) continue; // the league's own Inactive list is never disputed by a page (Adam 9:05 AM 12-07)
    const fives = (claims.five.get(id) ?? []).filter((f) => contradictsOut(f, outs));
    if (fives.length) rows.push({ id, outs, fives });
  }
  return rows;
}

/**
 * The men any fresh source has in its five, less the ones a source has Out: ids as strings. fiveFor's vote needs two pages on a man, so a five the Out man has just left is one short
 * while only one page names who starts for him; that one naming beats any guess of ours (depth-cols.js shortFiveFill). skip: pages not read. Pure.
 */
export function namedStarters(latest, team, skip = new Set()) {
  if (!latest?.teams?.[team]) return [];
  const { five, out } = claimsFor(latest, team, skip);
  return [...five.keys()].filter((id) => !out.has(id)).map(String);
}

export const idsOf = (b) => new Set(b.men.map((m) => m.id).filter((id) => id != null));

/**
 * The confirmed pages' five, man by man: the one rule for every screen and reader that asks who the confirmed pages start (the vote, the START chip and its Questionable settling, the news page,
 * readConfirmed). Each confirmed page gives one vote to each man of its five (by id); the five are the men with the most votes, RotoGrinders counting like any confirmed page (its marks are already
 * held back early: tools/lineups_rotogrinders.mjs distrustConfirmed). Adam's order 7:11 PM 12-23, on a replay of 436 team-games 11-06..12-22: this matched the five that started 411 times against
 * 406 for the old whole-five rule (Monster winning a split, RotoGrinders never settling one), and 31 against 26 on the 37 games where the two rules differ. A tie goes to the man in RotoWire's
 * five, then Monster's, read from the pages in play whether confirmed or not. The NBA's confirmed five is decided before this, by each caller (officialConfirmed).
 * block: one team's block; confs: the confirmed page keys in the vote; inPlay: the page keys in play (fresh and usable) for the tie. { q: Set of ids, cut: [ids that lost], votes: Map id -> pages }. Pure.
 */
export function confirmedVote(block, confs, inPlay = confs) {
  const votes = new Map();
  for (const k of confs) for (const id of idsOf(block[k])) votes.set(id, (votes.get(id) ?? 0) + 1);
  const tie = (k) => (inPlay.includes(k) && okBlock(block[k]) ? idsOf(block[k]) : new Set());
  const rw = tie("rotowire"),
    mon = tie("monster");
  const ranked = [...votes].sort(
    (x, y) =>
      y[1] - x[1] || Number(rw.has(y[0])) - Number(rw.has(x[0])) || Number(mon.has(y[0])) - Number(mon.has(x[0])),
  );
  return { q: new Set(ranked.slice(0, 5).map(([id]) => id)), cut: ranked.slice(5).map(([id]) => id), votes };
}

/** The lineup pages in play for one team: usable and fresh, less `skip` (one owner for the vote and the chip). Pure. */
export const pagesInPlay = (latest, team, skip = new Set()) => {
  const b = latest?.teams?.[team] ?? {};
  return LINEUP_KEYS.filter((k) => !skip.has(k) && okBlock(b[k]) && blockFresh(latest, k, b[k]));
};

/**
 * The five for one team: { q: ids that qualify to start, five: ids counted as the sources' five, used: sources in play, pages: the pages read, vote: true for a projected vote, conflict: text|null }.
 * `skip`: pages left out (one with a man not matched to a slate player). The NBA's confirmed five first; else, with any confirmed page, the men most confirmed pages name, spot by spot, a tie broken by
 * RotoWire's five, then Monster's; else projected: the men at least two pages name, ranked by page count and cut to five, a tie at the cut broken by Monster's five.
 */
function qualifying(latest, team, skip = new Set()) {
  const b = latest.teams?.[team] ?? {};
  const off = skip.has(OFFICIAL_KEY) ? null : officialConfirmed(b); // the NBA's Confirmed five decides ahead of the pages' vote (Adam 9:05 AM 12-07, official lineups at once); an Expected one has no vote
  const oks = pagesInPlay(latest, team, skip); // a source (or a team block carried alone) no longer fresh is left out of the vote
  const confs = oks.filter((k) => b[k].confirmed);
  const none = { q: new Set(), five: new Set(), used: oks, pages: oks, conflict: null };
  const pick = (used, q) => ({ q, five: q, used, pages: oks, conflict: null });
  if (off)
    return {
      q: idsOf(off),
      five: idsOf(off),
      used: [OFFICIAL_KEY],
      pages: [OFFICIAL_KEY, ...oks],
      conflict: null,
      official: true,
    };
  if (confs.length) {
    const { q, cut } = confirmedVote(b, confs, oks);
    return { ...pick(confs, q), cut }; // the men a confirmed page named who lost the vote are listed, never dropped unsaid
  }
  if (oks.length >= PAGES_AGREE) {
    // projected fives (or a confirmed mark that only backs): the men at least two pages name; a man a page marks Out is not counted (Adam 11-12)
    const count = new Map(),
      outAny = new Set(oks.flatMap((k) => b[k].men.filter((m) => m.status === "Out" && m.id != null).map((m) => m.id))); // a man any page marks Out takes no place in the vote
    for (const k of oks)
      for (const m of b[k].men) if (m.id != null && !outAny.has(m.id)) count.set(m.id, (count.get(m.id) ?? 0) + 1);
    const mon = b.monster && oks.includes("monster") ? idsOf(b.monster) : new Set();
    const ranked = [...count]
      .filter(([, n]) => n >= PAGES_AGREE)
      .sort((x, y) => y[1] - x[1] || Number(mon.has(y[0])) - Number(mon.has(x[0])));
    const q = new Set(ranked.slice(0, 5).map(([id]) => id));
    return { q, five: q, used: oks, pages: oks, vote: true, cut: ranked.slice(5).map(([id]) => id), conflict: null };
  }
  return none;
}

/**
 * The vote as the lineup bar and the minutes engine both use it (one copy): { first: qualifying() on every page, q: the five in force, dropped: null or { pages, names } when pages holding a man
 * not matched to a slate player were left out of the vote because two clean pages remained }.
 */
export function settledFive(latest, team, skip = new Set()) {
  const first = qualifying(latest, team, skip);
  let q = first,
    dropped = null;
  const dirty = first.used.filter((k) => latest.teams[team][k].men.some((m) => m.id == null));
  if (dirty.length) {
    const q2 = qualifying(latest, team, new Set([...skip, ...dirty]));
    if (q2.pages.length >= PAGES_AGREE && !q2.conflict) {
      dropped = {
        pages: dirty,
        names: [
          ...new Set(dirty.flatMap((k) => latest.teams[team][k].men.filter((m) => m.id == null).map((m) => m.name))),
        ],
      };
      q = q2;
    }
  }
  return { first, q, dropped };
}

/**
 * When the five in force (used: settledFive's q.used) was first read as it is now, in ms, or null when not known: five_since, stamped by tools/lineups_nba_read.mjs on the NBA's official
 * five (a block saved without it: its last change) and by tools/lineups_read.mjs on each page's, the first page to show it counting. Never a page's latest fetch, which moves every few minutes on an unchanged five. Pure.
 */
export function fiveSinceMs(latest, team, used) {
  const times = used.map((k) => {
    const b = latest.teams[team][k],
      src = latest.sources?.[k];
    if (k === OFFICIAL_KEY) return msOf(b.five_since ?? b.changed_at ?? b.confirmed_at);
    return msOf(b.five_since !== undefined ? b.five_since : (src?.unchanged_since ?? src?.saved_at ?? src?.fetched_at));
  });
  return times.length && !times.includes(null) ? Math.min(...times) : null;
}

/**
 * The five the minutes engine plays from, decided by the same vote as the bar (one owner; Adam 11-12): { ids: DraftKings ids in the five (a man any page marks Out left out), used: pages, kind:
 * "confirmed" | "partly confirmed" | "projected", named: id -> page keys, outs: names left out as Out, cut: names the vote cut at five, dropped (settledFive), why: null, or the words for no five }.
 * No five (ids empty, why set) on: the vote's conflict, a man Out on one page and in another's five (the bar's clash), a status not recognised, a man with no slate id, or no man two pages agree on.
 * skip: page keys not read (fetched at or after lock). names: id -> name for the words. Pure.
 */
export function fiveFor(latestIn, team, { skip = new Set(), names = new Map() } = {}) {
  const latest = fresh0(latestIn); // each source judged on its own: a read that carries no freshness is worked out here, never taken as fresh
  const none = (why, refused = false) => ({
    ids: [],
    used: [],
    kind: null,
    named: {},
    outs: [],
    cut: [],
    dropped: null,
    contested: [],
    contestedIds: [],
    why,
    refused,
  });
  const blocks = latest?.teams?.[team];
  if (!blocks) return none(null);
  const nameOf = (id, fb) => names.get(String(id)) ?? fb ?? "a man not on this slate";
  const { first, q, dropped } = settledFive(latest, team, skip); // the bar refuses on the first vote's conflict before it drops an unmatched page, so does this
  const claims = claimsFor(latest, team, skip),
    clash = outVsFive(claims),
    contested = new Set(clash.map((c) => c.id)); // a page not read makes no claim
  // Fresh sources that clash on a man (Out in one, in another's five) flag that man only: he is neither Out nor in the five; the others stand (Adam 11-13).
  const flagged = clash.map((c) => nameOf(c.id, c.outs[0].name));
  if (first.conflict || q.conflict) return none(`${first.conflict ?? q.conflict}; no five used`, true);
  const usedMen = q.used.flatMap((k) => blocks[k].men),
    unmatched = [...new Set(usedMen.filter((m) => m.id == null).map((m) => m.name))],
    unknown = [...new Set(usedMen.filter(unknownStatus).map((m) => m.name))];
  if (unmatched.length)
    return none(
      `${unmatched.join(", ")} in a lineup ${unmatched.length > 1 ? "are" : "is"} not matched to a slate player; no five used`,
      true,
    );
  if (unknown.length)
    return none(
      `${unknown.join(", ")} in a lineup ${unknown.length > 1 ? "have" : "has"} a status that was not recognised; no five used`,
      true,
    );
  const outIds = [...q.five].filter((id) => claims.out.has(id) && !contested.has(id)),
    ids = [...q.five].filter((id) => !claims.out.has(id) && !contested.has(id));
  if (!ids.length) {
    const read = q.used.map((k) => LABEL[k]);
    return none(
      q.five.size
        ? "every man in the five is Out; no five used"
        : !read.length
          ? "no lineup page could be used; no five used"
          : read.length === 1
            ? `only ${read[0]}'s lineup was read; one page alone does not set the five`
            : blocks[q.used[0]].men.length === 0
              ? "the confirmed five is empty; no five used"
              : `${read.join(" and ")} share no man two of them name; no five used`,
    );
  }
  const kind = q.used.every((k) => blocks[k].confirmed)
    ? "confirmed"
    : q.used.some((k) => blocks[k].confirmed)
      ? "partly confirmed"
      : "projected";
  const named = Object.fromEntries(ids.map((id) => [id, q.used.filter((k) => blocks[k].men.some((m) => m.id === id))]));
  const official = q.used.includes(OFFICIAL_KEY)
    ? { at: blocks[OFFICIAL_KEY].confirmed_at ?? null, changed_at: blocks[OFFICIAL_KEY].changed_at ?? null }
    : null; // the NBA's own five: the engine's words say so (engine.js confirmedOf)
  return {
    ids,
    used: q.used,
    kind,
    named,
    outs: outIds.map((id) => nameOf(id, claims.out.get(id)[0].name)),
    cut: (q.cut ?? []).map((id) => nameOf(id)),
    dropped,
    contested: flagged,
    contestedIds: [...contested],
    why: null,
    refused: false,
    official,
  };
}

export const OLD_FIVE = "the console's five is from an older lineup read; it refreshes at the next pull";

const sideText = (b, name) =>
  okBlock(b)
    ? `${name}${b.confirmed ? " (confirmed)" : " (projected)"}: ${b.men.map((m) => m.name).join(", ")}`
    : `${name}: ${b?.note ?? "not read"}`;

export function conflictRow(slate, team, latest, why, names) {
  const b = latest.teams?.[team] ?? {};
  return {
    id: `${slate}|${team}|conflict`,
    kind: "conflict",
    team,
    text: `${team}: the sources disagree (${why}); nothing proposed.`,
    sides: LINEUP_KEYS.map((k) => sideText(b[k], LABEL[k])),
    signature: JSON.stringify({
      why,
      names,
      m: okBlock(b.monster) ? b.monster.men.map((m) => m.name) : null,
      r: okBlock(b.rotowire) ? b.rotowire.men.map((m) => m.name) : null,
      ...(okBlock(b.rotogrinders) ? { g: b.rotogrinders.men.map((m) => m.name) } : {}),
    }),
  };
}

/** One man two fresh sources disagree on: a foot row naming him and both claims. The id carries his id, so the team's other rows are unaffected. */
export function contestedRow(slate, team, c, name, starts = false) {
  const words = (cl) => `${LABEL[cl.key]}${cl.lineup ? ` (${cl.lineup})` : ""}`;
  const outs = c.outs.map(words).join(" + "),
    fives = c.fives.map(words).join(" + ");
  return {
    id: `${slate}|${team}|conflict|${c.id}`,
    kind: "conflict",
    team,
    text: `${team}: ${name} is Out in ${outs} but in the five in ${fives}; he is not marked Out and the pages do not start him${starts ? ", but the console still shows him as a starter" : ""}; the other men stand.`,
    sides: [`Out: ${outs}`, `In the five: ${fives}`],
    signature: JSON.stringify({
      kind: "contested",
      id: c.id,
      o: c.outs.map((x) => x.key),
      f: c.fives.map((x) => x.key),
    }),
  };
}

export function checkRow(slate, team, kind, text, detail) {
  return { id: `${slate}|${team}|${kind}`, kind, team, text, sides: [], signature: JSON.stringify({ kind, detail }) };
}

/** Whether a proposal applies itself (Adam, 11-07): an Out from any source does; a start only when every lineup behind it is confirmed. A projected
 *  start, a name matched only nearly, or a stale read is information only. */
export function isAuto(p) {
  if (p.noApply || p.nearApply) return false;
  if (p.kind === "out") return true;
  return (
    p.kind === "starter" &&
    p.sources.length > 0 &&
    p.sources.every((s) => s.lineup === "confirmed") &&
    p.sources.some((s) => !BACKS_ONLY.includes(s.key) || p.sources.length > 1)
  );
}

/**
 * What the bar does with a read: { apply: [proposals to apply now], info: [proposals shown as words only] }. `news`: { team: { id: entry } }, the console's
 * record (console-card.js). A proposal applies once per id: once applied or undone it is never offered or applied again, whatever he did since; a failed one
 * is tried again only when its news changes; an Out the news itself reversed (state "reversed", server/slate/news-reverse.js) applies again if a source rules him Out again.
 */
export function autoPlan(result, news = {}) {
  const apply = [],
    info = [];
  for (const p of result.proposals) {
    const e = news[p.team]?.[p.id];
    if (e && e.state !== "reversed" && (e.state !== "failed" || e.sig === hashOf(String(p.signature)))) continue; // sig is the hash of its news (console-card.js)
    (p.auto ? apply : info).push(p);
  }
  return { apply, info };
}

/** What stays on the bar after his dismissals: `dismissed` is { id: signature }; a row returns when its sources change (its signature differs). */
export function visible(result, dismissed = {}) {
  const keep = (r) => dismissed[r.id] !== r.signature;
  return { ...result, proposals: result.proposals.filter(keep), conflicts: result.conflicts.filter(keep) };
}
