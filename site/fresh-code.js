// The page reloads itself once onto a new publish (12-25). Its scripts and stylesheets carry the build's version (site-src/module-graph.mjs withVersions), but the
// browser may still reuse its cached index.html after a publish (GitHub Pages allows 10 minutes, Safari can hold it longer), and that page names the previous
// publish's files while the data is fetched fresh: old code on new data, which a plain reload does not mend. So the page compares the version it was built with
// (the ?v= on this module's own address) with the one the newest publish wrote in baked/meta.json (read no-cache), at load and whenever the page is shown again;
// when they differ it reloads once with a fresh query on the page's address, which no cache holds. At most once per new version, remembered for the tab
// (sessionStorage), so a Pages copy that lags behind its meta.json can never loop.

const TRIED = "nbadfs-code-reload:";
const BUST = "_v";

/** The version this page's code was built with, from a module's own address ("...?v=<hash>"), or null on an unversioned copy. Pure. */
export const pageVersionOf = (moduleUrl) => {
  try {
    return new URL(moduleUrl).searchParams.get("v") || null;
  } catch {
    return null;
  }
};

/**
 * Where to reload, or null to stay: { pageVersion, liveVersion (meta.json's codeVersion), href (the page's address), tried (whether this tab already reloaded
 * for liveVersion) }. Stays when either version is unknown, when they match, or when this tab has tried that version already. The address keeps its own query
 * (the slate on show) and gains _v=<liveVersion>. Pure.
 */
export function reloadTarget({ pageVersion, liveVersion, href, tried }) {
  if (!pageVersion || typeof liveVersion !== "string" || !liveVersion || pageVersion === liveVersion || tried)
    return null;
  const u = new URL(href);
  u.searchParams.set(BUST, liveVersion);
  return u.href;
}

/** Reads meta.json's codeVersion (no-cache) and reloads when reloadTarget says so. A read that fails changes nothing and is said in the console (the page works without it). */
export async function checkCode({ moduleUrl, metaUrl, win = globalThis }) {
  let liveVersion = null;
  try {
    const r = await win.fetch(metaUrl, { cache: "no-cache" });
    liveVersion = (await r.json())?.codeVersion ?? null;
  } catch (e) {
    console.warn("The site's code version could not be read:", e.message);
    return null;
  }
  let tried = false;
  try {
    tried = win.sessionStorage.getItem(TRIED + liveVersion) === "1";
  } catch (e) {
    // with no sessionStorage the guard cannot be kept, so the page does not reload at all rather than risk a loop
    console.warn(
      "The site cannot remember a reload in this browser, so it will not reload onto a new publish:",
      e.message,
    );
    return null;
  }
  const target = reloadTarget({ pageVersion: pageVersionOf(moduleUrl), liveVersion, href: win.location.href, tried });
  if (!target) return null;
  try {
    win.sessionStorage.setItem(TRIED + liveVersion, "1");
  } catch (e) {
    console.warn(
      "The site cannot remember a reload in this browser, so it will not reload onto a new publish:",
      e.message,
    );
    return null;
  }
  win.location.replace(target);
  return target;
}

/** Checks at load and each time the page is shown again (a tab brought back, an iPad woken). Browser only. */
export function watchCode({ moduleUrl, metaUrl }) {
  const run = () => checkCode({ moduleUrl, metaUrl });
  run();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") run();
  });
  window.addEventListener("focus", run);
}
