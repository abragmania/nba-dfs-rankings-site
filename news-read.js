// When the news under the board was last read well, for the Cash ranks' time line (cash-time.js). Pure; the app's check answer (server/slate/pull-moves.js) and the public site's
// (site-src/shim/pull-moves.js) both use it.
import { freshnessOf, LINEUP_KEYS } from "./lineup-proposals.js?v=e6df9413eb7c";

/**
 * The time in ms, or null when not known. Two kinds of news decide who plays, the lineup pages and Basketball Monster's player news, and the older of the two is the answer, so one kind that stopped being
 * read is never hidden by the other. A read that failed never counts. latest: the lineup read with its looks; checkedAt: when the player news was last asked for and read (news/bbm/checked.json), null when
 * that is not known (the public site does not carry it), and the lineup pages then speak alone.
 */
export function newsReadMs(latest, nowMs, checkedAt = null) {
  const f = freshnessOf(latest, nowMs),
    newest = (list) => {
      const t = list.filter((v) => Number.isFinite(v) && v <= nowMs);
      return t.length ? Math.max(...t) : null;
    };
  const pages = newest(LINEUP_KEYS.map((k) => f[k]?.readMs)),
    asked = Date.parse(checkedAt ?? ""),
    player = Number.isFinite(asked) ? newest([asked, f.monster_news?.readMs]) : null;
  return pages !== null && player !== null ? Math.min(pages, player) : (pages ?? player);
}
