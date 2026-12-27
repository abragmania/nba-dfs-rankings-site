// Which writes are Adam's own clicks, told where the page's request is received (the lead, 12-16: with both apps left open, the first thing he himself changes on the computer that is not active
// makes it take over; pullnow/act-follow.js acts on it). A page writes by itself too (a build that ends, the Console's send after a pull, a browser's older settings going up), so each POST the
// page makes says how long ago he last pressed a key or a button in it (board/act-stamp.js), and only one within ACT_MS of that counts. The app's own writes, a file that came down from GitHub
// and a tool's request carry no such word, so none of them ever counts: the two computers cannot take over from each other in turn.

export const ACT_HEADER = "x-his-act";
/** How long after his last press a save is still his: the page's own wait before a save and its three tries while GitHub's data comes down, and no more. */
export const ACT_MS = 15_000;

/** The routes that save his marks, lineups, minutes and Console changes. A build counts from its press: the lineups it leaves are his work. */
const HIS_ROUTES = [
  /^\/api\/slate\/[^/]+\/(picks|no|lineups|spots|builds|working|late-marks|opt-settings|rule-sets|overrides|optimize)$/,
  /^\/api\/slate\/[^/]+\/(console|scenarios|console\/apply|console\/reverse)$/,
  /^\/api\/slate\/[^/]+\/whatifs(\/arm|\/delete)?$/,
  /^\/api\/minutes\/(settings|[^/]+\/snapshot|[^/]+\/team\/[A-Z]{2,4})$/,
  /^\/api\/minutes-overrides\/[^/]+\/team\/[A-Z]{2,4}$/,
  /^\/api\/depth\/[A-Z]{2,4}$/,
];
/** A body that changes nothing (a preview) or that the page sent by itself (the Console's automatic send, a browser's older settings or names going up). */
const notHis = (b) => b?.preview === true || b?.auto === true || b?.seed !== undefined || b?.first === true;

/** Whether a request is a save made by a press of his within ACT_MS. Pure. */
export function isHisAct({ method, headers }, pathname) {
  if (method !== "POST" || !HIS_ROUTES.some((re) => re.test(pathname))) return false;
  const said = headers?.[ACT_HEADER];
  return /^\d{1,9}$/.test(said ?? "") && Number(said) <= ACT_MS;
}

/** Calls tell() once, after the answer, when this request is his own change and was saved (a 200; a refused one changed nothing). Never throws into the answer. */
export function watchAct(req, res, pathname, tell) {
  if (!isHisAct(req, pathname)) return;
  res.once("finish", () => {
    if (res.statusCode === 200 && !notHis(req.jsonBody)) tell();
  });
}
