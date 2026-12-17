// The public site has no minutes engine, so a control that writes to the standing chart or the Minutes page (POST /api/minutes) can
// only be refused there. Such a control is drawn read-only on the site with one line saying where it is set, never as a button that
// fails. What the site keeps in the visitor's own browser (typed minutes, Outs, scenarios) is not here and stays as it is. Pure but
// for onSite, which reads the page.
import { isAutoExcluded } from "./excluded.js";

/** Whether this page is the public site (site-src/site.js marks its root). */
export const onSite = () =>
  typeof document !== "undefined" && document.documentElement?.classList?.contains("is-site") === true;

export const ROLE_IN_APP = "Set in the app: the public site shows his role and cannot change it";
export const IN_IN_APP = "He is Out tonight. Put him back in from the app; the public site cannot";
export const ASIDE_IN_APP = "Brought back in the app; the public site cannot change it";

/** The line for a man's S, B+ and role buttons on the site, or null where they work: a man the minutes engine knows takes a standing mark, which only the app saves
 *  (console-edits.js setRole). A man the news has Out is put back in by the app alone (the site has no minutes to give him); one the visitor sat himself keeps his buttons. T, S: the console model's team and his work on it. */
export const roleRo = (T, S, row, site) => {
  if (site && row.out) return (T?.tonight ?? []).includes(row.id) ? IN_IN_APP : null;
  return site && S?.role_marks !== undefined && T?.tier?.men?.[row.id]?.key ? ROLE_IN_APP : null;
};

/** The line for the Exclude button of a man shown excluded only because he is Out tonight, whose click puts him In on the Minutes page (excluded.js), or null. */
export const putInRo = (p, locked, site = onSite()) =>
  site && isAutoExcluded(p.dk_id, { locked }, [p]) ? IN_IN_APP : null;

/** The line for the restore arrow of typed minutes the Minutes page holds, or null: the Console's own typed minutes are brought back in the browser. */
export const asideRo = (aside, site = onSite()) => (site && aside?.src === "page" ? ASIDE_IN_APP : null);
