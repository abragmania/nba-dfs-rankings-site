// What goes out when the page is closed or reloaded with changes of his not yet answered (12-16). Each of the page's save lines (picks, NO lists, typed numbers, the working lineup, spots, builds) sends
// one request at a time, so a change waiting behind another used to go with the page. Each line keeps its unanswered changes here, and on pagehide they go once more, kept alive by the browser after the
// page is gone. The save already on its way is among them, as nobody can tell here whether it got there; the server lays them on what is saved at that moment. Nothing on the page waits for it.

/** A browser keeps at most 64 KB of such requests alive at once, all the lines' together, and refuses the one that passes it; a little is left for the player card's own (card-usage.js). */
export const LEAVE_BYTES = 62 * 1024;

const lines = [];
let listening = false;

/**
 * One save line's unanswered changes. order: which lines go first (the small ones, so a large build never takes their room). requests(changes) -> [{ url, body }], the changes in the order he made them;
 * the most wanted request first. tooLarge(request): called for one that does not fit; with none it is only logged. Returns { add(change) -> a function to call once that change is answered, send() }.
 */
export function createUnsaved({ api, what, order, requests, tooLarge = null }) {
  let changes = [];
  const line = { api, what, order, tooLarge, wanted: () => (changes.length ? requests(changes) : []) };
  return {
    add(change) {
      if (!lines.includes(line)) lines.push(line);
      if (!listening) globalThis.addEventListener?.("pagehide", () => sendLeaving(lines));
      listening = true;
      changes.push(change);
      return () => {
        changes = changes.filter((c) => c !== change);
      };
    },
    send: () => sendLeaving([line]),
  };
}

/** The page is going: every given line's last requests, in order, while they fit. */
function sendLeaving(given) {
  let left = LEAVE_BYTES;
  for (const { api, what, tooLarge, wanted } of [...given].sort((a, b) => a.order - b.order)) {
    for (const request of wanted()) {
      const { url, body } = request,
        text = JSON.stringify(body),
        bytes = new TextEncoder().encode(text).length;
      if (bytes > left) {
        console.warn(`The last save of ${what} is ${bytes} bytes, more than a closing page may send.`);
        tooLarge?.(request);
        continue;
      }
      left -= bytes;
      api(url, { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: text }).catch(
        (e) => console.warn(`The last save of ${what} was not answered before the page closed:`, e.message),
      );
    }
  }
}

/** The changes in groups of one key, each group in the order he made them. Pure. */
export function inGroups(changes, keyOf) {
  const groups = new Map();
  for (const c of changes) groups.set(keyOf(c), [...(groups.get(keyOf(c)) ?? []), c]);
  return [...groups.values()];
}

// ---------- a build, or spot changes, too large to go with the page: kept in this browser, sent when the slate is next opened ----------
const buildsKey = (slate) => `nbaboard.builds.unsent.${slate}`,
  spotsKey = (slate) => `nbaboard.spots.unsent.${slate}`;

/** What is kept under a key, taken out of the browser's storage; [] with none or no storage. */
function takeKept(key) {
  try {
    const list = JSON.parse(localStorage.getItem(key) ?? "[]");
    localStorage.removeItem(key);
    return Array.isArray(list) ? list : [];
  } catch {
    return []; // no storage here (a private window, a test): nothing was kept either
  }
}

function keep(key, item, what) {
  try {
    const kept = JSON.parse(localStorage.getItem(key) ?? "[]");
    localStorage.setItem(key, JSON.stringify([...(Array.isArray(kept) ? kept : []), item]));
  } catch (e) {
    console.warn(`${what} too large to send as the page closed could not be kept either:`, e.message);
  }
}
/** Keeps one build body ({ put }) for the slate's next open. */
export const keepForNextOpen = (slate, body) => keep(buildsKey(slate), body, "A build");
/** Keeps a closing page's spot changes, [{ body, was }] in click order (was: the lineup an assigned spot held before the click), for the slate's next open. */
export const keepSpotsForNextOpen = (slate, changes, at = new Date().toISOString()) =>
  keep(spotsKey(slate), { at, changes }, "Spot changes");

/**
 * Sends the builds kept for a slate, before its builds are read. Null with none kept. One the server has never had is sent as any new build is (it refuses one older than the build it holds). One it has
 * under the same id is not sent, since another page may have changed it after this one closed: when they differ, he is told.
 */
export function sendKeptBuilds({ api, toast }, slate) {
  const kept = takeKept(buildsKey(slate));
  if (!kept.length) return null;
  const url = `/api/slate/${encodeURIComponent(slate)}/builds`;
  const one = async (body) => {
    const has = (await api(url)).builds.find((b) => b.id === body.put.id);
    if (!has)
      await api(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    else if (JSON.stringify(has.lineups) !== JSON.stringify(body.put.lineups))
      toast(
        `Your last change to the ${body.put.mode} build was too large to save as the page closed; make it again.`,
        "err",
      );
  };
  const all = async () => {
    for (const body of kept)
      try {
        await one(body);
      } catch (e) {
        if (e.code === "NEWER_BUILD") continue; // a later build has taken its place, as it would have on the page
        const refused = e.status >= 400 && e.status < 500;
        if (!refused) keepForNextOpen(slate, body); // the server did not answer: tried again at the next open
        toast(
          `The ${body.put?.mode} build made as the page closed ${refused ? "could not be saved" : "is not saved yet"}: ${e.message}`,
          "err",
        );
      }
  };
  return all();
}

/** What a spot change leaves each spot it names holding: [[spot, lineup id or null]]. */
function spotsAfter({ assign, release, remove, bulk, restore }) {
  if (assign) return [[assign.spot, assign.lineup_id]];
  if (bulk) return bulk.assignments.map((a) => [a.spot, a.lineup_id]);
  if (restore)
    return Object.keys({ ...restore.expect, ...restore.spots }).map((n) => [n, restore.spots[n]?.lineup_id ?? null]);
  return [[release ?? remove, null]];
}
/**
 * The kept changes that may still go, on the spots as the server holds them now. An assignment is the one change the server takes whatever the spot holds, so it is left out here once the spot was given out
 * after the page closed, or holds a lineup neither his clicks nor the page before them had there; the server judges every other change itself (slate/spots.js applySpots). Pure.
 */
export function spotsToSend({ at, changes }, spots) {
  const his = new Map();
  for (const { body, was } of changes) {
    if (body.assign) his.set(body.assign.spot, [...(his.get(body.assign.spot) ?? []), was ?? null]);
    for (const [spot, id] of spotsAfter(body)) his.set(spot, [...(his.get(spot) ?? []), id]);
  }
  return changes
    .map((c) => c.body)
    .filter(({ assign }) => {
      if (!assign) return true;
      const now = spots[assign.spot];
      return his.get(assign.spot).includes(now?.lineup_id ?? null) && !(now?.assigned_at > at);
    });
}

/** Sends the spot changes kept for a slate, before its spots are read. Null with none kept. A spot that does not hold in the end what he gave it is named to him. */
export function sendKeptSpots({ api, toast }, slate) {
  const kept = takeKept(spotsKey(slate));
  if (!kept.length) return null;
  const url = `/api/slate/${encodeURIComponent(slate)}/spots`;
  const one = async (item) => {
    let { spots } = await api(url);
    const leaving = spotsToSend(item, spots);
    if (leaving.length)
      try {
        const body = JSON.stringify({ leaving });
        ({ spots } = await api(url, { method: "POST", headers: { "content-type": "application/json" }, body }));
      } catch (e) {
        if (e.code !== "NOTHING_CHANGED") throw e; // each had landed already or is refused on the spots as they are: told apart below
      }
    const wanted = new Map(item.changes.flatMap((c) => spotsAfter(c.body))),
      lost = [...wanted].filter(([spot, id]) => (spots[spot]?.lineup_id ?? null) !== id).map(([spot]) => spot);
    if (lost.length)
      toast(
        `Your last change to ${lost.join(", ")} was too large to save as the page closed, and the spots have changed since; make it again.`,
        "err",
      );
  };
  const all = async () => {
    for (const item of kept)
      try {
        await one(item);
      } catch (e) {
        const refused = e.status >= 400 && e.status < 500 && e.code !== "SYNC_RUNNING";
        if (!refused) keepSpotsForNextOpen(slate, item.changes, item.at); // the server did not answer: tried again at the next open
        toast(
          `The spot changes made as the page closed ${refused ? "could not be saved" : "are not saved yet"}: ${e.message}`,
          "err",
        );
      }
  };
  return all();
}
