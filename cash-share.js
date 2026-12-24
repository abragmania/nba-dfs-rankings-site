// The page's ask for the cash ranks' near-optimal lineups and the live best lineup (Adam's question Q90, 10:45 AM 12-08; the live lineup 1:47 PM 12-16; the server's side is
// server/lineup/cash-share-route.js, the search server/lineup/near-optimal.js).
// The ranks are drawn at every draw, but the search is asked for only when what it reads changes (Adam: recompute only when the board changes): the slate, each man's id, salary, projection, floor,
// slots, team, game and In or Out marks, the men left out (Doubtful), the what-if layer and the screen's own locks and excludes. Until the first answer the cards say the lineups are being worked
// out; after a change the last answer stands until the new one comes. An answer to an ask that a newer one has replaced is dropped, whichever lands last, so old numbers are never drawn over a
// newer state. An ask the server stopped for another board (409 SUPERSEDED) is asked again shortly while this board is still the one shown (code review of 4bc4d075, item 1), at most
// SUPERSEDED_TRIES times; any other failure is said at the foot and no answer is shown for that board (item 2: the cards and the foot agree).
const ASK_DELAY_MS = 200; // a burst of draws (a pull's rows arriving) asks once
const SUPERSEDED_DELAY_MS = 700,
  SUPERSEDED_TRIES = 5;

/** What the search reads, as one string: the page asks again only when it changes. picks: the screen's { locks, excludes }, or none. Pure. */
export function askKey(slate, players, leave, changes, picks = null) {
  const men = (players ?? []).map((p) => [
    p.dk_id,
    p.salary,
    p.projection,
    p.floor,
    p.roster_positions,
    p.team,
    p.game,
    p.his ?? null,
    p.play_unknown === true,
    p.ours?.playing ?? null,
    p.whatif?.out === true,
  ]); // our engine's word on who plays, never TwoGun's status (the identity boundary)
  return JSON.stringify([slate, men, leave, changes ?? [], picks?.locks ?? [], picks?.excludes ?? []]);
}

/** This page view's own id, sent with each ask: the server stops a search only for a newer ask from the same page, so a second Cash ranks page never stops the first's (tracker TO DO 6). */
const newAsker = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

/**
 * deps: { api, slate(), onAnswer() (redraw), asker (this page's id; a new one unless a test names it) }. Returns { near(players, leave, changes, { locks, excludes, soon }) -> { near (the last answer or null), error (null or why), current (the answer is for
 * this board) }, last() (the same with nothing asked; current false), renew() (the next near asks afresh), reset() }. soon: his own press, asked at once instead of after ASK_DELAY_MS.
 */
export function createShareAsk({ api, slate, onAnswer, setTimer = setTimeout, clearTimer = clearTimeout, asker = newAsker() }) {
  let asked = null,
    answered = null,
    answer = null,
    error = null,
    timer = null,
    anew = false; // he asked for it to be worked out again: the next ask says so, and the server searches past what it keeps
  function ask(key, body, wait, tries = 0) {
    asked = key;
    clearTimer(timer);
    timer = setTimer(
      () => {
        const name = slate();
        api(`/api/slate/${encodeURIComponent(name)}/cash-share`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...body, asker }),
        })
          .then((a) => {
            if (slate() !== name || asked !== key) return; // a newer ask has replaced this one
            answer = { slate: name, a };
            answered = key;
            error = null;
            onAnswer();
          })
          .catch((e) => {
            if (slate() !== name || asked !== key) return; // another board is asked for now
            if (e?.code === "SUPERSEDED" && tries + 1 < SUPERSEDED_TRIES)
              return ask(key, body, SUPERSEDED_DELAY_MS, tries + 1); // stopped for another board's ask: this board is still shown, so ask again
            error =
              e?.code === "SUPERSEDED"
                ? `stopped ${SUPERSEDED_TRIES} times for other boards' asks`
                : (e?.message ?? String(e));
            answered = key;
            onAnswer();
          });
      },
      wait,
    );
  }
  const held = () => (answer?.slate === slate() ? answer.a : null); // another slate's answer is never shown
  return {
    near(players, leave, changes, { locks = [], excludes = [], soon = false } = {}) {
      const key = askKey(slate(), players, leave, changes, { locks, excludes });
      if (key !== asked) {
        const again = anew;
        anew = false;
        ask(
          key,
          {
            leave,
            ...(changes?.length ? { whatif: changes } : {}),
            ...(locks.length ? { locks } : {}),
            ...(excludes.length ? { excludes } : {}),
            ...(again ? { again } : {}),
          },
          soon || again ? 0 : ASK_DELAY_MS,
        );
      }
      const failed = answered === key && error !== null; // this board's ask failed: no answer is shown, so the cards and the foot agree (review item 2)
      return { near: failed ? null : held(), error: failed ? error : null, current: answered === key };
    },
    last: () => ({ near: held(), error: null, current: false }),
    /** The next near() asks again whatever it asked last, and has the lineups searched for afresh; the last answer stands, not current, until then. */
    renew() {
      asked = answered = error = null;
      anew = true;
      clearTimer(timer);
    },
    reset() {
      asked = answered = answer = error = null;
      anew = false;
      clearTimer(timer);
    },
  };
}
