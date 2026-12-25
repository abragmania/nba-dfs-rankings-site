// The first load of the board (walk-through 12-04, item 8): the public site answers 503 on a site file now and then, and a first load that hit one showed only
// "Could not load the board" with nothing to press. It tries once more by itself after RETRY_MS, then shows the reason with a Retry button that runs the load again.
// `run` is the load (throws on failure); `firstLoad()` is true while no slate is on the page, so a later failure of something else is not retried here.
import { esc } from "./board-util.js?v=17beba72ef44";

export const RETRY_MS = 2500;

/** Runs `run` with one automatic second try and then a Retry button in `box` (a DOM element). `wait` and `onFail` exist for the tests. */
export async function loadWithRetry(run, { box, firstLoad = () => true, wait = (ms, f) => setTimeout(f, ms) }) {
  const attempt = async (second) => {
    try {
      await run();
    } catch (e) {
      if (!second && firstLoad()) {
        wait(RETRY_MS, () => attempt(true));
        return;
      }
      box.innerHTML = `<div class="fatal">Could not load the board: ${esc(e.message)} <button type="button" id="fatalRetry">Retry</button></div>`;
      box.querySelector("#fatalRetry")?.addEventListener("click", () => {
        box.innerHTML = `<div class="fatal">Loading the board…</div>`;
        attempt(true);
      });
    }
  };
  await attempt(false);
}
