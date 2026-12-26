// The card's bio file (data/players/bio.json, written by slate/bio-refresh.js) and the one question the card asks of it: what is known of this man on this team. Read by the app's own
// /api/player-bio route and, as a baked copy, by the public site's. A man is found through the one identity resolver (lib/on-team.js), on his own team only, so no name is matched here.
import fs from "../../site/shim/fs.js?v=8ee5c77b97bd";
import path from "../../site/shim/path.js?v=8ee5c77b97bd";
import { dataDir, warn } from "../../site/shim/log.js?v=8ee5c77b97bd";
import { manOnTeam } from "./on-team.js?v=8ee5c77b97bd";

export const BIO_SCHEMA = 1;
export const bioFile = (root = dataDir()) => path.join(root, "players", "bio.json");

/** The saved file: { doc, damaged }. No file is an empty one; a file that does not parse or has no men list is damaged and never written over. */
export function readBio(root = dataDir()) {
  let text;
  try {
    text = fs.readFileSync(bioFile(root), "utf8");
  } catch (e) {
    if (e?.code === "ENOENT") return { doc: { schema: BIO_SCHEMA, men: {} }, damaged: false };
    throw e;
  }
  try {
    const doc = JSON.parse(text);
    if (doc && typeof doc === "object" && doc.men && typeof doc.men === "object" && !Array.isArray(doc.men))
      return { doc, damaged: false };
  } catch (e) {
    warn("player bio file unreadable, left as it is", { message: e.message });
  }
  return { doc: { schema: BIO_SCHEMA, men: {} }, damaged: true };
}

/** What the file holds of a man on a DK team: { bio: his entry or null, as_of }. Nobody on his team by that name, or two, is no bio (null), never another man's. */
export function bioFor(doc, name, team) {
  const mine = Object.entries(doc?.men ?? {})
    .filter(([, m]) => m?.team === team)
    .map(([id, m]) => ({ id, name: m.name }));
  const hit = mine.length ? manOnTeam(mine, name, team, { idOf: (c) => c.id })?.hit : null;
  return { bio: hit ? doc.men[hit.id] : null, as_of: doc?.as_of ?? null };
}
