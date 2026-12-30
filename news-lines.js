// The News column's lines, made from the change log's rows (server/slate/change-log.js; news-col.js draws them). Pure.
// A line is one team at one stamp: the men the news, a lineup check, the NBA's official lineup read or a pull moved In or Out or into or out of the five,
// then the minutes that moved with it. His own clicks, the Console and the engine's re-plans make no line.
const NOT_NEWS = new Set(["you", "console", "engine"]);
const OFFICIAL = "the NBA's official lineup read"; // server/slate/change-log.js OFFICIAL_LINEUP_BY (a page module never loads server code)
export const FALLOUT_MS = 90000; // how long after the news a minutes move still counts as its fallout
export const FALLOUT_MEN = 3;

/** Everything after the first name ("Jaren Jackson Jr." → "Jackson Jr."). */
export const shortName = (name) =>
  String(name ?? "")
    .split(" ")
    .slice(1)
    .join(" ") || String(name ?? "");

const roleWord = (r) => (r.to === "starter" ? "starts" : r.from === "starter" ? "to bench" : `to ${r.to}`);

/** The top net minutes movers on the line's team within the window, the news men left out; whole minutes, moves under 1 dropped. */
function falloutOf(line, ids, minutes) {
  const net = new Map();
  for (const r of minutes) {
    const after = Date.parse(r.at) - line.ms;
    if (r.team !== line.team || after < 0 || after > FALLOUT_MS || ids.has(r.dk_id)) continue;
    if (!Number.isFinite(r.min_from) || !Number.isFinite(r.min_to)) continue;
    const m = net.get(r.dk_id) ?? { name: r.name, min: 0 };
    m.min += r.min_to - r.min_from;
    net.set(r.dk_id, m);
  }
  return [...net.values()]
    .filter((m) => Math.abs(m.min) >= 1 - 1e-9)
    .sort((a, b) => Math.abs(b.min) - Math.abs(a.min))
    .slice(0, FALLOUT_MEN)
    .map((m) => ({ name: shortName(m.name), min: Math.round(m.min) }));
}

/**
 * rows: the GET's rows, newest first. colourOf(team) → { t1 }. Returns newest first:
 * [{ at, team, colour, confirmed, men: [{ dk_id, name, from?, to?, role?, min }], fallout: [{ name, min }] }]. A man's min: the whole minutes the news moved him by, 0 when it is not known.
 * confirmed: the official lineup read changed two or more roles on the team at once; its line names the new starters only, beside any In or Out.
 */
export function newsLines(rows, colourOf) {
  const groups = new Map(),
    minutes = [];
  for (const r of rows ?? []) {
    if (r.kind === "minutes") minutes.push(r);
    if ((r.kind !== "out_in" && r.kind !== "role") || NOT_NEWS.has(r.by)) continue;
    if (r.kind === "out_in" && !(r.min_from > 0) && !(r.min_to > 0)) continue; // a man with no minutes either way (G League, two-way, the end of the bench) going Out or coming back is not news
    const key = `${r.team} ${r.at}`,
      g = groups.get(key) ?? { at: r.at, ms: Date.parse(r.at), team: r.team, rows: [] };
    g.rows.push(r);
    groups.set(key, g);
  }
  return [...groups.values()]
    .sort((a, b) => b.ms - a.ms)
    .map((g) => {
      const men = new Map(),
        inOrder = [...g.rows].reverse(); // the GET turns one stamp's lines back to front
      for (const r of inOrder) {
        const m = men.get(r.dk_id) ?? { dk_id: r.dk_id, name: r.name, min: 0 };
        if (!m.min && Number.isFinite(r.min_from) && Number.isFinite(r.min_to))
          m.min = Math.round(r.min_to - r.min_from); // both of a man's rows carry the same two figures
        if (r.kind === "out_in") Object.assign(m, { from: r.from, to: r.to });
        else m.role = roleWord(r);
        men.set(r.dk_id, m);
      }
      const confirmed = g.rows.filter((r) => r.kind === "role" && r.by === OFFICIAL).length >= 2;
      for (const m of men.values()) if (m.to === "Out") delete m.role;
      const shown = [...men.values()]
        .filter((m) => !confirmed || m.to || m.role === "starts")
        .map((m) => (confirmed && !m.to ? { ...m, name: shortName(m.name) } : m));
      return {
        at: g.at,
        team: g.team,
        colour: colourOf(g.team).t1,
        confirmed,
        men: shown,
        fallout: falloutOf(g, new Set(men.keys()), minutes),
      };
    });
}
