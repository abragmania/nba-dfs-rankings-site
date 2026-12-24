// When a page last asked the app for something, so the background passes can stand aside while Adam is using it (usage/warm.js). What an open page asks by itself every minute, and what the app's own
// watcher, pulls and checks ask, is not use: a board left open on a screen must not hold a pass all day.
const BY_ITSELF =
  /^\/api\/(?:slates|now|pull-status|boxes\/freshness|board-check\/[^/]+|slate\/[^/]+\/(?:pull-stamp|resend))$/;

/** Whether this request is someone using the app. pathname: the request's path. Pure. */
export const isUse = (pathname) => pathname.startsWith("/api/") && !BY_ITSELF.test(pathname);

let last = null;
/** Notes a request, when it is use. */
export function noteUse(pathname, nowMs = Date.now()) {
  if (isUse(pathname)) last = nowMs;
}
/** The moment of the last use in ms, or null when there has been none since the app started. */
export const lastUseMs = () => last;
