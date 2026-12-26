// The Pull now controller: createPullNow, which wires the button, the status poll, the upload and the panel, moved out of pull-now.js.
import { postSalaryFile, pickCsv } from "./salary-upload-ui.js?v=ca5eaaab3a6a";
import {
  keepPanelInWindow,
  pullLine,
  buttonText,
  busyOf,
  freshnessOf,
  statHtml,
  pullNowHtml,
  lightKey,
  lineHtml,
  shouldReload,
  withPressLast,
  CALM,
  earlyLine,
  STATUS_POLL_MS,
} from "./pull-now.js?v=ca5eaaab3a6a";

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
    status: null,
    statusErr: null,
    open: false,
    secOpen: [],
    foot: [],
    footExtra: [],
    app: !runner || runner.upload === true,
    upload: null,
  }; // app: the salary upload is drawn: the app's route, or the site's runner that takes the file (site-src/site-upload.js; Adam 10:21 AM 12-09)
  let timer = null,
    polling = null,
    lastPollMs = -Infinity,
    lastLineHtml = null,
    lastFoot = "",
    presses = 0;
  const tick = () => {
    s.nowMs = now();
    s.firstTipMs = firstTipMs?.() ?? null;
    s.allStarted = started?.(s.nowMs) ?? false;
  }; // the clock and the tips the tag's ages are read against (redrawn at every status read, so the ages move with it)
  const draw = () => {
    tick();
    const btn = doc?.getElementById("pullNowBtn");
    if (!btn) return;
    const b = busyOf(s),
      level = freshnessOf(s).level;
    btn.classList?.toggle("fa", level === "amber");
    btn.classList?.toggle("fr", level === "red");
    btn.textContent = s.running ? buttonText(s) : b.busy ? "Pulling…" : "Pull now";
    btn.disabled = b.busy;
    btn.title = s.running
      ? "A pull is running"
      : b.busy
        ? `Don't press: ${b.why}`
        : (s.siteTitle ?? "Pull TwoGun's board now, rebuild the slate and save it");
    if (s.running)
      for (const el of doc.querySelectorAll?.("#pullNowStat .pnsumtext, #pullNowStat .pnnow span") ?? [])
        el.textContent = freshnessOf(s).text; // the seconds of "Pulling, 7 s" move with the button's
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
    const slate = new URLSearchParams(globalThis.location?.search ?? "").get("slate");
    const r = await fetchImpl(`/api/pull-status${slate ? `?slate=${encodeURIComponent(slate)}` : ""}`, {
      cache: "no-store",
    });
    const body = await r.json().catch(() => null);
    if (!r.ok || !body || typeof body !== "object") throw new Error(`the app answered ${r.status}`);
    return body;
  };
  /** One status read: paced by pollMs unless forced, skipped while the page is hidden. A failed read keeps the earlier answer and says so. */
  function poll(force = false) {
    if (polling) return polling; // a read in flight answers every caller
    if (doc?.visibilityState === "hidden") return Promise.resolve();
    if (!force && now() - lastPollMs < Math.max(0, pollMs - 500)) return Promise.resolve();
    lastPollMs = now();
    polling = (async () => {
      await null; // so the assignment below always lands before this ends
      try {
        s.status = withPressLast(await (runner?.status ? runner.status() : appStatus()), s.pressLast);
        s.statusErr = null;
      } catch (e) {
        s.statusErr = e?.message ?? "no answer";
      } finally {
        polling = null;
      }
      drawStat();
    })();
    return polling;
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
    try {
      const r = await fetchImpl("/api/pull-now", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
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
    if (s.running || busyOf(s).busy) return;
    s.running = true;
    s.startedMs = now();
    s.label = file ? "Uploading…" : (runner?.label ?? "Pulling…");
    drawStat(); // the summary says "Pulling…" from the press, not from the next status read
    const early = earlyLine(s.status, runner);
    if (early) show(early, "bad"); // said at once, not after the run's other reads (walk-through 12-01, item 5); the run's own line replaces it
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
            cloud: s.status.running.cloud === "running" ? "idle" : s.status.running.cloud,
          },
        }; // this run is over; the read below says what else runs
      drawStat(); // the summary's "Pulling… don't press" ends with the answer, not at the next status read (walk-through 12-01, item 5)
    }
    const mine = ++presses;
    s.pressLast = result?.last ?? null; // the site's press names its new pull (site-pull.js pressLast): the chip shows it at once and no status read takes it back (withPressLast)
    if (s.pressLast) s.status = withPressLast(s.status ?? {}, s.pressLast);
    s.lineAtMs = now();
    s.lineOnly = result.only ?? null; // "twogun": all but TwoGun was read, which is no failed pull (pull-now-fresh.js pressFailed)
    s.lineFile = Boolean(file); // an upload's answer is said under its own button
    s.lineKind = result.state; // when and of what kind this press's words were: a later good pull (or, for "saved", a publish) ends their red (freshnessOf)
    if (file) s.upload = { busy: false, line: result.line, cls: CALM.has(result.state) ? "" : "bad" }; // the upload's answer under its button too
    show(result.line, CALM.has(result.state) ? "" : "bad", runner?.actions?.(result) ?? []);
    drawStat();
    if (shouldReload(result)) await reload?.();
    if (pollMs) await poll(true);
    if (runner) {
      s.heldLight = lightKey(s);
      drawStat();
    } // the site's badge cannot clear by itself, so the press's result stays until the published read moves
    // The site's press then watches for its publish on Pages, capped (site-pull.js follow): once served the page takes it and the line says "New numbers live.", else why not (Adam 3:56 PM 12-07).
    if (runner?.follow && result?.follow) {
      const say = (w) => {
        if (w && presses === mine) {
          show(`${s.line} ${w}`, s.lineCls, s.actions);
          drawStat();
        }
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
      const b = busyOf(s);
      if (b.busy) {
        s.upload = { busy: false, line: `Not sent: ${b.why}; upload when it ends.`, cls: "bad" };
        drawStat();
        return null;
      }
      s.upload = { busy: true, line: `Uploading ${file.name}…`, cls: "" };
      return press({ file });
    }
    s.upload = { busy: true, line: `Uploading ${file.name}…`, cls: "" };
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
      if (s.app && !s.upload?.busy && !s.running) pickCsv(doc, upload);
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
