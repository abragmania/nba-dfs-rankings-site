// Full screen (Player list header): hides the optimizer panel so the table takes the width. Remembered per viewer; under 900 px
// wide with nothing stored it starts on. Late Optimize (late swap) needs the panel, so the button and the hiding step aside then.
// Moved out of board.js unchanged (file split, 11-17).
import { fullScreenPref } from "./panel.js?v=930c0bd3f73c";
import { IPAD_QUERY } from "./columns.js?v=930c0bd3f73c";

const FS_KEY = "nbaboard.fullscreen";
/** Makes the button, draws it once, and returns apply(), which draws it again. */
export function createFullScreen({ panel, tryStore, stickyHeights, fixTableWidth }) {
  const $ = (id) => document.getElementById(id);
  // An iPad either way up starts with the Optimizer shown, its built lineups in view (Adam 1:09 AM 12-25: make it work upright too, as it was).
  let fullScreen = fullScreenPref(
    tryStore(() => localStorage.getItem(FS_KEY)),
    window.matchMedia?.(IPAD_QUERY).matches ? 1400 : window.innerWidth,
  );
  const fsBtn = document.createElement("button");
  fsBtn.className = "chip";
  fsBtn.id = "fsBtn";
  fsBtn.type = "button";
  $("colsBtn").closest(".colsw").before(fsBtn);
  function apply() {
    const on = fullScreen && !panel.lateSwap();
    document.body.classList.toggle("fs-list", on);
    fsBtn.hidden = Boolean(panel.lateSwap());
    fsBtn.textContent = fullScreen ? "Show optimizer" : "Full screen";
    fsBtn.setAttribute("aria-pressed", String(fullScreen));
    stickyHeights();
  }
  fsBtn.addEventListener("click", () => {
    fullScreen = !fullScreen;
    tryStore(() => localStorage.setItem(FS_KEY, fullScreen ? "1" : "0"));
    apply();
    fixTableWidth(); // the table's held width is the other layout's until measured again
  });
  // The arrow before the "Optimizer" heading (panel.js) is drawn again with the panel, so one listener on the page runs the same button's toggle.
  document.addEventListener("click", (e) => {
    if (e.target.closest?.(".ohide")) fsBtn.click();
  });
  // turning the iPad changes which columns are drawn (ui-sweep.css), so the held widths are measured again
  window.matchMedia?.("(max-width:1023px)").addEventListener?.("change", () => requestAnimationFrame(fixTableWidth));
  apply();
  return apply;
}
