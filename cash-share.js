// The page's ask for the cash ranks' near-optimal lineups (Adam's question Q90, 10:45 AM 12-08; the server's side is server/lineup/cash-share-route.js, the search server/lineup/near-optimal.js).
// The ranks are drawn at every draw, but the search is asked for only when what it reads changes (Adam: recompute only when the board changes): the slate, each man's id, salary, projection,
// slots, team, game and In or Out marks, the men left out (Questionable and Doubtful) and the what-if layer. Until the first answer the cards say the lineups are being worked out; after a change
// the last answer stands until the new one comes (a second or less on a main slate). An ask the server stopped for another board (409 SUPERSEDED) is asked again shortly while this board is still
// the one shown (code review of 4bc4d075, item 1), at most SUPERSEDED_TRIES times; any other failure is said at the foot and no answer is shown for that board (item 2: the cards and the foot agree).
const ASK_DELAY_MS = 200; // a burst of draws (a pull's rows arriving) asks once
const SUPERSEDED_DELAY_MS = 700,
  SUPERSEDED_TRIES = 5;

/** What the search reads, as one string: the page asks again only when it changes. Pure. */
export function askKey(slate, players, leave, changes) {
  const men = (players ?? []).map((p) => [
    p.dk_id,
    p.salary,
    p.projection,
    p.roster_positions,
    p.team,
    p.game,
    p.his ?? null,
    p.play_unknown === true,
    p.ours?.playing ?? null,
    p.whatif?.out === true,
  ]); // our engine's word on who plays, never TwoGun's status (the identity boundary)
  return JSON.stringify([slate, men, leave, changes ?? []]);
}

/** deps: { api, slate(), onAnswer() (redraw) }. Returns { near(players, leave, changes) -> { near (the last answer or null), error (null or why), current (the answer is for this board) } }. */
export function createShareAsk({ api, slate, onAnswer, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let asked = null,
    answered = null,
    answer = null,
    error = null,
    timer = null;
  function ask(key, leave, changes, tries = 0) {
    asked = key;
    clearTimer(timer);
    timer = setTimer(
      () => {
        const name = slate();
        api(`/api/slate/${encodeURIComponent(name)}/cash-share`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ leave, ...(changes?.length ? { whatif: changes } : {}) }),
        })
          .then((a) => {
            if (slate() !== name) return;
            answer = { slate: name, a };
            answered = key;
            error = null;
            onAnswer();
          })
          .catch((e) => {
            if (slate() !== name || asked !== key) return; // another board is asked for now
            if (e?.code === "SUPERSEDED" && tries + 1 < SUPERSEDED_TRIES) return ask(key, leave, changes, tries + 1); // stopped for another board's ask: this board is still shown, so ask again
            error =
              e?.code === "SUPERSEDED"
                ? `stopped ${SUPERSEDED_TRIES} times for other boards' asks`
                : (e?.message ?? String(e));
            answered = key;
            onAnswer();
          });
      },
      tries ? SUPERSEDED_DELAY_MS : ASK_DELAY_MS,
    );
  }
  return {
    near(players, leave, changes) {
      const key = askKey(slate(), players, leave, changes);
      if (key !== asked) ask(key, leave, changes);
      const failed = answered === key && error !== null; // this board's ask failed: no answer is shown, so the cards and the foot agree (review item 2)
      return {
        near: !failed && answer?.slate === slate() ? answer.a : null,
        error: failed ? error : null,
        current: answered === key,
      }; // another slate's answer is never shown
    },
    reset() {
      asked = answered = answer = error = null;
      clearTimer(timer);
    },
  };
}
