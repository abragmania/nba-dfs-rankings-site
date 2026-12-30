/**
 * When any lineup source first showed this man in a CONFIRMED five for his team, in ms, or null: the earliest of the NBA's own file and the lineup pages, each by when its five first read as it does
 * now. No age limit and no vote: the board has already moved him, and this says only that it was a confirmed five that did it (five-alert.js). latest: news/lineups/latest.json, or null. Pure.
 */
export function confirmedSince(latest, team, id) {
  const times = Object.values(latest?.teams?.[team] ?? {})
    .filter((b) => b?.confirmed === true && b.men?.some((m) => String(m.id) === String(id) && m.status !== "Out"))
    .map((b) => Date.parse(b.confirmed_at ?? b.five_since ?? ""))
    .filter(Number.isFinite);
  return times.length ? Math.min(...times) : null;
}
