// The header's BOARD group: Player list, Cash ranks, GM Mode and Injuries, four looks at the same player pool. Cash ranks, GM Mode and Injuries keep their own
// listeners on the hidden #pvsw switch (cash-view.js, gm-view.js, inj-view.js); this module presses those buttons from the header, from any tab, and lights
// exactly one header button while the board is up and none while another tab is.

/** Body classes of the tabs that cover the board. */
const COVERS = ["lineups-on", "console-on", "scenario-on", "log-on", "cv-on", "lsw-on"];

/** Which BOARD button is lit for these body classes ("list", "cash", "gm" or "inj"), or null when another tab covers the board. Pure. */
export function boardLit(has) {
  if (COVERS.some((c) => has(c))) return null;
  return has("inj-on") ? "inj" : has("gm-on") ? "gm" : has("cash-on") ? "cash" : "list";
}
/** The hidden switch's button for each BOARD button but the Player list. */
const PRESS = { gm: "[data-gm]", inj: "[data-inj]", cash: '[data-pv="cash"]' };

/** Wires the group: `top` is the header element (its buttons are redrawn, its listener is not), `body` the page body, `sw` the hidden #pvsw switch. */
export function mountBoardSwitch({ top, body, sw }) {
  const has = (c) => body.classList.contains(c);
  const press = (sel) => sw.querySelector(sel)?.click();
  let leaving = false; // the Player list press made on the way to Cash ranks or GM Mode must not close the screen about to be opened

  function sync() {
    const lit = boardLit(has);
    for (const b of top.querySelectorAll('[data-view="list"],[data-bv]')) {
      const on = lit === (b.dataset.bv ?? "list");
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
    }
  }

  top.addEventListener("click", (e) => {
    const b = e.target.closest('[data-view="list"],[data-bv]');
    if (!b || leaving) return;
    const want = b.dataset.bv ?? "list";
    if (want === "list") {
      if (has("cash-on")) press('[data-pv="list"]'); // the plain list is back; GM Mode and Injuries close through board.js's own handler
      return;
    }
    if (boardLit(has) === want) return;
    if (boardLit(has) === null) {
      leaving = true;
      try {
        top.querySelector('[data-view="list"]')?.click(); // closes whatever covers the board, as the Player list button does
      } finally {
        leaving = false;
      }
    }
    press(PRESS[want] ?? PRESS.cash);
  });

  if (typeof MutationObserver === "function") {
    new MutationObserver(sync).observe(body, { attributes: true, attributeFilter: ["class"] });
    new MutationObserver(sync).observe(top, { childList: true }); // the header is redrawn with innerHTML
  }
  sync();
}
