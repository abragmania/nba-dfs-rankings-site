// The Pull now controller: createPullNow, which wires the button, the status poll, the upload and the panel, moved out of pull-now.js.
import { postSalaryFile, pickCsv } from "./salary-upload-ui.js?v=21d7195c6cfe";
import {
  keepPanelInWindow,
  pullLine,
  buttonView,
  siteWaits,
  busyOf,
  freshnessOf,
  statHtml,
  freshHtml,
  pullNowHtml,
  lineHtml,
  shouldReload,
  withPressLast,
  lineTone,
  earlyLine,
  STATUS_POLL_MS,
} from "./pull-now.js?v=21d7195c6cfe";

const READING_MS = 2_000; // while a source is being read the status is asked for this often, so the row's "reading" ends with the read
const MORE_PRESSES = 3; // presses sent to the app beside the one running: each is a request the browser holds open, and it holds only six to one app

export function createPullNow({
  doc = globalThis.document,
  now = Date.now,
  every = globalThis.setInterval?.bind(globalThis),
  stop = globalThis.clearInterval?.bind(globalThis),
  reload,
  runner = null,
  fetchImpl = (...a) => fetch(...a),
  pollMs = doc === globalThis.document ? STATUS_POLL_MS : 0,
  firstTipMs = null,
  started = null, // (nowMs) -> whether every game has started (pull-now-fresh.js allStarted over the board's men)
  onStatus = null, // (status) -> told of each status read that worked
  shown = null, // () -> { name, pullable } of the slate on show when the day has more than one, else null: the status and the press are then about that slate
} = {}) {
  const s = {
    running: false,
    startedMs: 0,
    nowMs: 0,
    label: "Pulling…",
    siteTitle: runner?.title ?? null,
    line: "",
    lineCls: "",
    actions: [],
    asked: {}, // the sources whose Refresh he pressed and no status has taken up yet: { id: true } (pull-sources.js)
    status: null,
    statusErr: null,
    open: false,
    secOpen: [],
    foot: [],
    footExtra: [],
    app: !runner || runner.upload === true,
    site: Boolean(runner),
    upload: null,
  }; // site: the public site's runner, whose button may wait (pull-now.js siteWaits). app: the salary upload is drawn: the app's route, or the site's runner that takes the file (site-src/site-upload.js; Adam 10:21 AM 12-09)
  let timer = null,
    polling = null,
    lastPollMs = -Infinity,
    lastLineHtml = null,
    lastFoot = "",
    presses = 0,
    watching = null, // the quick status reads while a source is being read
    lineSlate = null, // the slate on show at the last press, whose result the line is
    statusSlate = null; // the slate the held status is about
  const slateShown = () => shown?.()?.name ?? null;
  /** Whether he has switched from `slate`, on a day with two, to the other one. */
  const left = (slate) => Boolean(slate && slateShown() && slate !== slateShown());
  const more = []; // presses made while one runs, already sent to the app, which joins them (server/pullnow/press.js): their answers are shown after the one before
  const tick = () => {
    s.nowMs = now();
    s.firstTipMs = firstTipMs?.() ?? null;
    s.allStarted = started?.(s.nowMs) ?? false;
  }; // the clock and the tips the tag's ages are read against (redrawn at every status read, so the ages move with it)
  const draw = () => {
    tick();
    const btn = doc?.getElementById("pullNowBtn");
    if (!btn) return;
    const b = buttonView(s),
      level = freshnessOf(s).level;
    btn.classList?.toggle("fr", level === "red");
    btn.classList?.toggle("pnbusy", level === "busy");
    btn.textContent = b.text;
    btn.disabled = b.disabled;
    btn.title = b.title;
    if (!s.running) return;
    for (const el of doc.querySelectorAll?.("#pullNowStat .pnsumtext, #pullNowStat .pnnow span") ?? [])
      el.textContent = freshnessOf(s).text; // the seconds of "Pulling, 7 s", counted each second
    for (const el of doc.querySelectorAll?.("#pullNowStat .pnfresh") ?? []) el.innerHTML = freshHtml(s);
  };
  const drawStat = () => {
    tick();
    const el = doc?.getElementById("pullNowStat");
    if (el?.parentNode) el.outerHTML = statHtml(s); // a stand-in element (the tests) has no parent: nothing to redraw
    const line = doc?.getElementById("pullNowLine"),
      lineNow = lineHtml(s);
    if (line?.parentNode && lineNow !== lastLineHtml) {
      line.outerHTML = lineNow;
      lastLineHtml = lineNow;
    } // the badge lives in the line's box
    draw();
    keepPanelInWindow(doc);
  };
  const appStatus = async () => {
    const slate = slateShown() ?? new URLSearchParams(globalThis.location?.search ?? "").get("slate");
    const r = await fetchImpl(`/api/pull-status${slate ? `?slate=${encodeURIComponent(slate)}` : ""}`, {
      cache: "no-store",
    });
    const body = await r.json().catch(() => null);
    if (!r.ok || !body || typeof body !== "object") throw new Error(`the app answered ${r.status}`);
    return body;
  };
  /** One status read: paced by pollMs unless forced, skipped while the page is hidden. A failed read keeps the earlier answer and says so. */
  function poll(force = false) {
    if (!s.running && s.line && left(lineSlate)) show(""); // the last press was for the slate he left
    if (s.status && left(statusSlate)) {
      s.status = null; // its times are the other slate's: "Checking…" until this one's are read
      statusSlate = null;
      drawStat();
    }
    if (polling) return polling; // a read in flight answers every caller
    if (doc?.visibilityState === "hidden") return Promise.resolve();
    if (!force && now() - lastPollMs < Math.max(0, pollMs - 500)) return Promise.resolve();
    lastPollMs = now();
    polling = (async () => {
      await null; // so the assignment below always lands before this ends
      try {
        let asked, read;
        do {
          asked = slateShown();
          read = await (runner?.status ? runner.status() : appStatus());
        } while (asked !== slateShown()); // he switched slates while it was read: the answer is about the one he left
        s.status = withPressLast(read, left(lineSlate) ? null : s.pressLast); // a press for the other slate says nothing of this one's times
        statusSlate = asked;
        s.statusErr = null;
      } catch (e) {
        s.statusErr = e?.message ?? "no answer";
      } finally {
        polling = null;
      }
      drawStat();
      watchReads();
      if (!s.statusErr) onStatus?.(s.status);
    })();
    return polling;
  }
  const reading = () => Object.values(s.status?.refresh ?? {}).some((r) => r?.reading);
  /** While the app reads a source, on his press or by itself, the status is read every READING_MS; when it ends the page looks for new numbers. */
  function watchReads() {
    if (watching !== null || !reading()) return;
    watching =
      every?.(async () => {
        await poll(true);
        if (reading() || watching === null) return;
        stop?.(watching);
        watching = null;
        await reload?.();
      }, READING_MS) ?? null;
  }
  /** Refresh beside one source: "reading" from the press, then what the status says of it. */
  async function refreshSource(id) {
    if (s.site || s.asked[id]) return;
    s.asked[id] = true;
    drawStat();
    const at = shown?.();
    let why = null;
    try {
      const r = await fetchImpl("/api/pull-now/source", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ source: id, ...(at?.pullable ? { slate: at.name } : {}) }),
      });
      if (!r.ok) why = `the app answered ${r.status}`;
    } catch (e) {
      why = `no answer from the app (${e.message})`;
    }
    if (polling) await polling; // one begun before the press knows nothing of it
    if (!why) await poll(true);
    delete s.asked[id];
    if (why && s.status?.refresh)
      s.status.refresh[id] = { ...s.status.refresh[id], reading: false, failMs: now(), why };
    drawStat();
    if (!why && !reading()) await reload?.(); // read already
  }
  const show = (text, cls = "", actions = []) => {
    s.line = text ?? "";
    s.lineCls = cls;
    s.actions = actions;
    const el = doc?.getElementById("pullNowLine");
    if (!el) return;
    if (el.parentNode) {
      lastLineHtml = lineHtml(s);
      el.outerHTML = lastLineHtml;
    } // the page: the line's box is drawn afresh in place
    else {
      el.textContent = s.line;
      el.className = `pnline${cls ? ` ${cls}` : ""}`;
    } // a stand-in element (the tests)
  };
  const appRun = async () => {
    const at = shown?.();
    try {
      const r = await fetchImpl("/api/pull-now", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(at?.pullable ? { slate: at.name } : {}),
      });
      const body = await r.json().catch(() => null);
      if (body?.line) return body;
      return {
        state: "failed",
        line: `Pull failed: the app answered ${r.status}${body?.error?.message ? ` (${body.error.message})` : ""}.`,
      };
    } catch (e) {
      return { state: "unknown", line: pullLine({ state: "unknown", why: `the app did not answer (${e.message})` }) };
    }
  };
  async function press({ file = null } = {}) {
    // file: the site's upload, which rides the site runner's press (site-src/site-pull.js run({ upload }))
    if (s.site && siteWaits(s)) return;
    lineSlate = slateShown();
    if (s.running) {
      // the app takes the press at once: it joins the pull that runs, or one fresh pull follows it when that one had begun reading before this press
      if (more.length < MORE_PRESSES) more.push(appRun());
      return;
    }
    const mine = ++presses; // counted from its start: a new press ends the site's watch of an earlier one
    s.running = true;
    s.startedMs = now();
    s.label = file ? "Uploading…" : (runner?.label ?? "Pulling…");
    drawStat(); // the summary says "Pulling…" from the press, not from the next status read
    const early = earlyLine(s.status, runner);
    if (early) show(early); // said at once, not after the run's other reads (walk-through 12-01, item 5); the run's own line replaces it
    timer = every?.(draw, 1000) ?? null;
    let result;
    try {
      result = runner
        ? await runner.run({
            progress: (text, label) => {
              if (label) s.label = label;
              show(text);
              draw();
            },
            ...(file ? { upload: file } : {}),
          })
        : await appRun();
      while (more.length) {
        // each answer is shown as it comes, the button still counting, then the next press's: the same words again when it had joined the pull just shown
        const next = more.shift();
        show(result.line, lineTone(result));
        s.startedMs = now();
        if (shouldReload(result)) await reload?.();
        result = await next;
      }
    } catch (e) {
      result = { state: "failed", line: pullLine({ state: "failed", why: e.message }) };
    } finally {
      s.running = false;
      if (timer !== null) stop?.(timer);
      timer = null;
      if (s.status?.running)
        s.status = {
          ...s.status,
          running: {
            ...s.status.running,
            local: null,
            cloud: s.site && s.status.running.cloud === "running" ? "idle" : s.status.running.cloud,
          },
        }; // this run is over (the cloud's only on the site, whose press it is); the read below says what else runs
      drawStat(); // the summary's "Pulling" ends with the answer, not at the next status read (walk-through 12-01, item 5)
    }
    s.pressLast = result?.last ?? null; // the site's press names its new pull (site-pull.js pressLast): the chip shows it at once and no status read takes it back (withPressLast)
    if (s.pressLast) s.status = withPressLast(s.status ?? {}, s.pressLast);
    s.lineAtMs = now();
    s.lineOnly = result.only ?? null; // "twogun": all but TwoGun was read, which is no failed pull (pull-now-fresh.js pressFailed)
    s.lineFile = Boolean(file); // an upload's answer is said under its own button
    s.lineKind = result.state; // when and of what kind this press's words were: a later good pull (or, for "saved", a publish) ends their red (freshnessOf)
    if (file) s.upload = { busy: false, line: result.line, cls: lineTone(result) }; // the upload's answer under its button too
    show(result.line, lineTone(result), runner?.actions?.(result) ?? []);
    drawStat();
    if (shouldReload(result)) await reload?.();
    if (pollMs) await poll(true);
    // The site's press then watches for its publish on Pages, capped (site-pull.js follow): once served the page takes it and the line says "New numbers live.", else why not (Adam 3:56 PM 12-07).
    if (runner?.follow && result?.follow) {
      const say = (w, end = null) => {
        if (!w || presses !== mine) return;
        if (!end) show(`${s.line} ${w}`, s.lineCls, s.actions);
        else {
          // what a watch brought: it stands in place of the line that said it was waiting
          s.lineAtMs = now();
          s.lineKind = end.state;
          s.lineOnly = end.only ?? null;
          if (end.last) {
            s.pressLast = end.last;
            s.status = withPressLast(s.status ?? {}, end.last);
          }
          if (s.lineFile) s.upload = { busy: false, line: w, cls: lineTone(end) };
          show(w, lineTone(end), runner.actions?.(end) ?? []);
        }
        drawStat();
      };
      runner
        .follow(result, {
          mine: () => presses === mine,
          live: async () => {
            await reload?.();
            if (pollMs) await poll(true);
          },
          say,
        })
        .catch((e) => console.warn(`The site's deploy watch stopped (${e?.message ?? e}).`));
    }
    return result;
  }
  /** His salary file posted (salary-upload-ui.js); a slate built from it reaches the page through the same in-page refresh as a pull. */
  async function upload(file) {
    if (runner) {
      // the site: checked, sent to GitHub and built by the cloud job, followed as a press (site-src/site-upload.js)
      if (siteWaits(s)) {
        s.upload = { busy: false, line: `Not sent: ${busyOf(s).why}; upload when it ends.`, cls: "bad" };
        drawStat();
        return null;
      }
      s.upload = { busy: true, line: `Uploading ${file.name}…`, cls: "" };
      return press({ file });
    }
    const waits = s.running || Boolean(s.status?.running?.local); // the app takes the file now and builds it when the pull ends (server/slate/salary-upload.js)
    s.upload = {
      busy: true,
      line: waits ? `Waiting for the pull to end, then building from ${file.name}…` : `Uploading ${file.name}…`,
      cls: "",
    };
    drawStat();
    const r = await postSalaryFile(file, fetchImpl);
    s.upload = { busy: false, line: r.line, cls: r.cls };
    drawStat();
    if (r.built) await reload?.();
    if (pollMs) await poll(true);
    return r;
  }
  doc?.addEventListener?.("click", (e) => {
    if (e.target?.closest?.("#pullNowBtn, #pullNowBadge")) {
      press();
      return;
    } // the badge is Pull now: the same function and the same lock
    if (e.target?.closest?.("[data-pn-upload]")) {
      if (s.app && !s.upload?.busy && !(s.site && s.running)) pickCsv(doc, upload);
      return;
    }
    const source = e.target?.closest?.("[data-pn-source]")?.dataset?.pnSource;
    if (source) {
      refreshSource(source);
      return;
    }
    if (e.target?.closest?.("[data-pn-toggle]")) {
      s.open = !s.open;
      drawStat();
      return;
    }
    const sec = e.target?.closest?.("[data-pn-sec]")?.dataset.pnSec;
    if (sec) {
      s.secOpen = s.secOpen.includes(sec) ? s.secOpen.filter((k) => k !== sec) : [...s.secOpen, sec];
      drawStat();
      return;
    } // a section opens and shuts here; a status read redraws the panel with the same ones open
    if (s.open && !e.target?.closest?.(".pnpanel")) {
      s.open = false;
      drawStat();
    }
    const act = e.target?.closest?.("[data-pn-action]");
    if (act) {
      const a = s.actions[Number(act.dataset.pnAction)];
      if (a) show(a.run() ?? "", "", []);
    }
  });
  doc?.addEventListener?.("keydown", (e) => {
    if (e.key === "Escape" && s.open) {
      s.open = false;
      drawStat();
    }
  });
  if (pollMs && doc) {
    doc.addEventListener?.("visibilitychange", () => {
      if (doc.visibilityState !== "hidden") poll();
    });
    every?.(() => poll(), pollMs);
    poll(true);
  }
  return {
    html: () => {
      tick();
      return pullNowHtml(s);
    },
    press,
    upload,
    state: () => ({ ...s }),
    show,
    poll,
    /** The page's own sections and Sources rows (board.js): redrawn only when they changed, so a tap in the open panel is never lost to a refresh. */
    setFoot(sections, extra = []) {
      const key = JSON.stringify([sections, extra]);
      if (key === lastFoot) return;
      lastFoot = key;
      s.foot = sections;
      s.footExtra = extra;
      drawStat();
    },
  };
}
