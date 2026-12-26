// The Pull now badge and the published-changes lines, moved out of pull-now.js.
import { lastName } from "./console-model.js?v=f5ab7a92f7e1";
import { withFreshness, claimsFor, outVsFive, keptWords } from "./lineup-proposals.js?v=f5ab7a92f7e1";

/** The badge's words from a light-check answer, or null with nothing to say: { text, title }. Only a difference is ever said; what could not be read goes in the title and the panel, never as "no changes". Pure. */
export function badgeView(light) {
  const changes = light?.changes ?? [];
  if (!changes.length) return null;
  const n = changes.length,
    words = changes.map((c) => c.text).join(", ");
  const text = light.site
    ? `The lineup read has ${n} ${n === 1 ? "man" : "men"} Out that the board still plays: ${words}`
    : `${n} change${n === 1 ? "" : "s"} since your pull: ${words}`;
  const unread = (light.unknown ?? []).map((u) => u.source);
  const kept = changes.filter((c) => c.kept).map((c) => `${c.text}: ${c.kept}`); // an Out kept from a source no longer fresh says so
  const details = changes.filter((c) => c.detail).map((c) => `${c.text}: ${c.detail}`); // a change's men and figures (ownership moved)
  return {
    text,
    title: [
      `${text}. Press to pull.`,
      kept.length ? `Kept Outs: ${kept.join("; ")}.` : null,
      details.length ? `${details.join("; ")}.` : null,
      light.note ?? null,
      unread.length ? `Not read: ${unread.join(", ")}` : null,
    ]
      .filter(Boolean)
      .join(" "),
  };
}

/**
 * The public site's light check, from what it can read with no server: men its published lineup read has Out whom the published board still plays. Nothing else can be read from a browser, so nothing else is claimed. A near-name match is left out.
 * in: { latest (the baked lineup read, or null), readWhy (why it could not be read, when that is so), players (the board's rows), nowMs }. atMs is the read's own time, null when it has none. Returns { atMs, changes, unknown, site, note }. Pure.
 */
export function publishedChanges({ latest, readWhy = null, players, nowMs }) {
  const gen = Date.parse(latest?.generated_at ?? "");
  const base = {
    atMs: Number.isNaN(gen) ? null : gen,
    changes: [],
    site: true,
    note: "From the published lineup read only; TwoGun, the NBA report and Monster's news page cannot be read from this site.",
  };
  if (!latest)
    return {
      ...base,
      unknown: [{ source: "Published lineup read", why: readWhy ?? "the site has none for this slate" }],
    }; // a read with every source stale still gives its kept Outs (Adam 11-13)
  const playing = new Map((players ?? []).filter((p) => p.minutes > 0).map((p) => [String(p.dk_id), p]));
  const out = new Map(),
    wf = withFreshness(latest, nowMs); // the engine's own claims: kept Outs stand, one a fresh five cancels or two fresh feeds dispute does not count (Adam 11-13)
  for (const team of Object.keys(latest.teams ?? {})) {
    const claims = claimsFor(wf, team),
      contested = new Set(outVsFive(claims).map((c) => c.id));
    for (const [id, cl] of claims.out) {
      const p = !contested.has(id) && cl.some((c) => !c.near) ? playing.get(String(id)) : null; // a near-name match is left out
      const keptBy = cl.every((c) => c.held)
        ? [...new Set(cl.map((c) => keptWords(wf, c.key, wf.teams?.[team]?.[c.key])).filter(Boolean))]
        : [];
      if (p)
        out.set(p.dk_id, {
          key: `man:${p.dk_id}:OUT`,
          text: lastName(p.name),
          source: "lineups",
          ...(keptBy.length ? { kept: keptBy.join("; ") } : {}),
        });
    }
  }
  return { ...base, changes: [...out.values()], unknown: [] };
}
