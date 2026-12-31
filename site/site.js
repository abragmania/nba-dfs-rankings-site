// The public site's page script, loaded before board.js: sends the page's /api calls to the browser stand-in, adds the time this copy
// was published to the header's stamps, says so when this browser will not keep a visitor's changes, and gives the Pull now button its GitHub runner.
import { installApi } from "./static-api.js?v=b799add9a32c";
import { onKeepFailure } from "./shim/fs.js?v=b799add9a32c";
import { createSitePull, askPanel } from "./site-pull.js?v=b799add9a32c";
import { siteRelay } from "./relay-pull.js?v=b799add9a32c";
import { watchCode } from "./fresh-code.js?v=b799add9a32c";

// first, so a page reused from the cache after a publish moves onto the new one before it draws (fresh-code.js)
watchCode({ moduleUrl: import.meta.url, metaUrl: new URL("../baked/meta.json", import.meta.url).href });
installApi();
document.documentElement.classList.add("is-site");
// The header's Pull now runs the cloud job here (site-pull.js), through the pull relay when its address is set; board.js reads this before it draws the header.
globalThis.nbadfsSitePull = createSitePull({
  relay: siteRelay(),
  ask: askPanel(document),
  slateOnShow: () => document.getElementById("slateSel")?.value || new URLSearchParams(location.search).get("slate"),
});

const eastern = (iso) => {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
};

// The header is redrawn whole on many events, so the stamp is put back whenever it has gone.
function showPublished(text) {
  const top = document.getElementById("top");
  if (!top) return;
  const ensure = () => {
    const stamps = top.querySelector(".stamps");
    if (!stamps || stamps.querySelector(".site-pub")) return;
    const el = document.createElement("span");
    el.className = "site-pub";
    el.textContent = "Published ";
    const b = document.createElement("b");
    b.textContent = `${text} ET`;
    el.append(b);
    stamps.append(el);
  };
  ensure();
  new MutationObserver(ensure).observe(top, { childList: true });
}

async function readMeta() {
  try {
    const r = await fetch(new URL("../baked/meta.json", import.meta.url), { cache: "no-cache" });
    const text = eastern((await r.json())?.publishedAt);
    if (text) showPublished(text);
  } catch (e) {
    console.warn("The published time could not be read:", e.message); // the page works without it
  }
}

onKeepFailure(() => {
  if (document.querySelector(".site-keep")) return;
  const el = document.createElement("div");
  el.className = "site-keep";
  el.textContent = "This browser is not keeping your changes: they last until this page is closed.";
  document.body.append(el);
});

// The visit is noted once per opening, after the header is drawn (or 30 seconds, should it never be), so it takes nothing from the page's own loading.
function noteWhenDrawn(tries = 0) {
  if (!document.getElementById("pullNowBtn") && tries < 60) {
    setTimeout(noteWhenDrawn, 500, tries + 1);
    return;
  }
  globalThis.nbadfsSitePull.noteVisit?.();
}

readMeta();
noteWhenDrawn();
