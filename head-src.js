// A man's headshot address, one copy for the Cash ranks (cash-view.js) and the Constellation tab (constellation.js); moved out of cash-view.js unchanged (Adam 2:50 PM 12-11, one copy of each helper).
// The app's cached copy through the share route; the public site the NBA's CDN itself, its ids from the file baked at publish (baked/slates/<slate>/heads.json, site-src/heads-bake.mjs; review of 4bc4d075,
// item 3), since the browser cannot read the NBA's files. A man with no id: none (his logo shows, counted at the foot).

/** deps: { slate() (the slate on show), redraw() (called when the baked ids arrive) }. Returns { headOf(near) -> (p) => address | null }. near: the cash-share answer (null before the first). */
export function createHeads({ slate, redraw }) {
  const site = () => Boolean(globalThis.nbadfsSitePull),
    siteHeads = new Map(); // slate -> { dk_id: [personId, name] } | "loading" | {} (none baked: every card a logo)
  function bakedHeads(name) {
    if (!site() || siteHeads.has(name)) return siteHeads.get(name) ?? null;
    siteHeads.set(name, "loading");
    fetch(new URL(`baked/slates/${encodeURIComponent(name)}/heads.json`, import.meta.url), { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((doc) => {
        siteHeads.set(name, doc?.ids && typeof doc.ids === "object" ? doc.ids : {});
        if (name === slate()) redraw();
      });
    return null;
  }
  // big: the large picture, for a man drawn across a fifth of the screen (GM Mode)
  const headOf =
    (near) =>
    (p, big = false) => {
      if (!near) return null; // before the first answer: the logo (the CDN's address comes with the answer, cash-heads.js HEAD_URL: one copy)
      const baked = site() ? bakedHeads(slate()) : null,
        id = near.heads?.[String(p.dk_id)] ?? (baked && baked !== "loading" ? baked[String(p.dk_id)]?.[0] : undefined);
      return id == null
        ? null
        : site()
          ? String((big ? near.heads_big_cdn : near.heads_cdn) ?? "").replace("{id}", id) || null
          : `/api/slate/${encodeURIComponent(slate())}/cash-share?head=${id}${big ? "&big=1" : ""}`;
    };
  return { headOf };
}

/** The player card's photo: (p) => address | null. The ids come with the same answer GM Mode asks for (GET .../gm), asked once a slate when a card first opens; a read that fails leaves the logo and is asked again at the next card. */
export function createCardHeads({ slate, api, redraw }) {
  const { headOf } = createHeads({ slate, redraw }),
    answers = new Map(); // slate -> the answer | null while asked
  return (p) => {
    const name = slate();
    if (!name || p.dk_id == null) return null;
    if (!answers.has(name)) {
      answers.set(name, null);
      api(`/api/slate/${encodeURIComponent(name)}/gm`).then(
        (out) => {
          answers.set(name, out);
          redraw();
        },
        (e) => {
          answers.delete(name);
          console.warn("The player photos could not be read; the team logo is shown:", e.message);
        },
      );
    }
    return headOf(answers.get(name) ?? null)(p, true);
  };
}
