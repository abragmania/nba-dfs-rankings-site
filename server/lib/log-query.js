// The one check of a player card's ?name=&team= query (the log, bio and usage routes). Its own file, with no imports but the team list, so the public site's build
// carries the real check: espn/espn.js, which re-exports it, is a stand-in there.
import { isKnownTeam } from "../../teams.js?v=511d13a6e41b";

/** Validates the route's query at the boundary. Returns { ok: true, name, team } or { ok: false, message }. The name is
 *  trimmed before it is checked; the team must be one of the 30 DraftKings codes (teams.js, the one list). */
export function checkLogQuery(params) {
  const raw = params.get("name"),
    team = params.get("team");
  const name = typeof raw === "string" ? raw.trim() : "";
  if (!name || name.length > 80 || /[\u0000-\u001f\u007f]/.test(name))
    return { ok: false, message: "name is required, up to 80 characters, no control characters." };
  if (!isKnownTeam(team))
    return { ok: false, message: "team must be one of the 30 DraftKings team codes (for example SAC)." };
  return { ok: true, name, team };
}
