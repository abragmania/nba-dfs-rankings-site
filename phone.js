// The phone view (Adam picked design C, 3:01 PM 11-30): under 600 px wide the board is a bottom tab bar (Players, Lineups, Build, GM, Cash, More) over a compact top, the
// Build screen and the Players screen. At 600 px and up this file does nothing and builds nothing. It draws no second copy of any action: every tap is the desktop's own
// control (board.js's click handler by data attribute, the panel's own Cash / GPP, count and Build buttons restyled by phone.css, the header's own tabs clicked for the
// Lineups, Console and Log screens). The screens redraw from the board's own state when the optimizer panel or the player rows redraw (observers), never from a copy.
import { PHONE_QUERY, tabPresses, morePresses } from "./phone-model.js?v=42070e6728dc";
import { tuneOpt, stepCount, tuneCard, drawBuild, drawPlayers } from "./phone-draw.js?v=42070e6728dc";

// More (walk-through 12-04, item 1): Scenario and Entries had no button on a touch screen (the header's are hidden); More opens a small sheet over the bar whose buttons press those header controls.
const TABS = [
  ["players", "Players", "☰"],
  ["lineups", "Lineups", "▤"],
  ["build", "Build", "⚙"],
  ["gm", "GM", "◉"],
  ["cash", "Cash", "$"],
  ["more", "More", "⋯"],
];
/** The bar's own tabs; every other screen is reached from More and lights it (Adam 10:45 to 10:50 AM 12-28: the player list and Lineups first, GM Mode and Cash ranks next, the Console with the rest). */
const barTab = (t) => (TABS.some(([k]) => k === t) ? t : "more");

/** The header's own buttons a tab press clicks (phone-model.js tabPresses names them). */
const HEADER = {
  list: '#top [data-view="list"]',
  lineups: '#top [data-view="lineups"]',
  console: "#csBtn",
  log: "#lgBtn",
};

/** ctx: { S (the board's state), panel, visible() (the rows the table shows), shown() (his picks as the list shows them), livePicks(), colourOf(team), when(tip) }. */
export function createPhone(ctx) {
  const { S } = ctx,
    mq = window.matchMedia(PHONE_QUERY),
    body = document.body,
    $ = (id) => document.getElementById(id);
  let from = null,
    made = false,
    sub = "build",
    frame = 0,
    /* from: where the open card was opened from ("Lineup #1 · slot PG" from a Build slot, null from the player list): its Back says so */ drawn =
      { build: "", chips: "", list: "", count: "" };
  const open = { lk: false, ex: false };

  /** The screen on show: the header's own tabs decide Lineups, Console and Log; the player list's view is Build or Players. */
  function tabNow() {
    const c = body.classList;
    return c.contains("log-on")
      ? "log"
      : c.contains("inj-on") ||
          c.contains("cv-on") ||
          c.contains("lsw-on") ||
          c.contains("ent-on") ||
          c.contains("scenario-on") ||
          c.contains("minutes-on")
        ? "more"
        : c.contains("gm-on")
          ? "gm"
          : c.contains("console-on")
            ? "console"
            : c.contains("lineups-on")
              ? "lineups"
              : c.contains("cash-on") // Cash ranks stays set behind the other tabs, so it is asked last
                ? "cash"
                : sub;
  }
  let moreOpen = false;
  const esc = (s) =>
    String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
  /** The More sheet: a button for each of the header's controls that exists on this page now. */
  function drawMore() {
    const sheet = $("phMore");
    if (!sheet) return;
    const sn = $("snBtn"),
      en = document.querySelector("[data-entab]");
    sheet.hidden = !moreOpen;
    if (!moreOpen) return;
    const lt = body.classList.contains("light"),
      nv = body.classList.contains("navy"),
      tb = (attr, v, label, on) => `<button type="button" ${attr}="${v}" class="${on ? "on" : ""}">${label}</button>`;
    const themes = `<div class="ph-themes" role="group" aria-label="Theme">${tb("data-shade", "dark", "Dark", !lt)}${tb("data-shade", "light", "Light", lt)}${tb("data-theme", "black", "Black", !lt && !nv)}${tb("data-theme", "navy", "Navy", !lt && nv)}</div>`; // finding 13: the header's theme switch is hidden on a touch screen, so it lives here
    const lo = $("lsBtn"),
      loOn = lo?.hasAttribute("data-late"); // Late Optimize: the header's own switch (Adam 9:39 PM 12-08), hidden on a touch screen
    const looks = `<button type="button" data-ph-act="console">Console</button><button type="button" data-ph-act="log">Log</button><button type="button" data-ph-act="inj">Injuries</button>`; // the header's BOARD group, hidden on a touch screen (Adam 5:36 PM 12-23)
    sheet.innerHTML = `${themes}${looks}${lo ? `<button type="button" data-ph-act="late" aria-pressed="${loOn}"${lo.disabled ? ` disabled title="${esc(lo.title ?? "")}"` : ""}>${loOn ? "Leave Late Optimize" : "Late Optimize"}</button>` : ""}${sn ? `<button type="button" data-ph-act="scenario">Scenario</button>` : ""}${$("cvBtn") ? `<button type="button" data-ph-act="constellation">Constellation</button>` : ""}${$("mwBtn") ? `<button type="button" data-ph-act="minutes">Minutes</button>` : ""}${en ? `<button type="button" data-ph-act="entries">Entries</button>` : ""}`;
  }
  // The pull status is the desktop's own header status (one source), shown by phone.css as one line under the slate picker on every tab (Adam 5:53 PM 12-05); tapping it opens its own panel.
  function act(a) {
    const click = (sel) => document.querySelector(sel)?.click();
    moreOpen = false;
    if (a === "late") {
      sub = "build";
      click("#lsBtn");
    } // its section is on the Build screen
    else if (a === "console" || a === "log") for (const b of tabPresses(tabNow(), a)) click(HEADER[b]);
    else if (a === "scenario" && !body.classList.contains("scenario-on")) {
      for (const b of morePresses(tabNow())) click(HEADER[b]); // the Lineups or the Console under it closes first
      click("#snBtn");
    } else if (a === "constellation" && !body.classList.contains("cv-on")) {
      for (const b of morePresses(tabNow())) click(HEADER[b]);
      click("#cvBtn");
    } else if (a === "minutes" && !body.classList.contains("minutes-on")) {
      for (const b of morePresses(tabNow())) click(HEADER[b]);
      click("#mwBtn");
    } else if (a === "cash" || a === "inj")
      click(`#top [data-bv="${a}"]`); // the header's own switch closes whatever covers the board first (board-switch.js)
    else if (a === "gm" && (!body.classList.contains("gm-on") || tabNow() === "more")) {
      if (tabNow() !== "build" && tabNow() !== "players") click('#top [data-view="list"]'); // GM Mode is a view of the list's own screen, so whatever covers it closes first
      click("[data-gm]");
    } // Build or Players in the bar goes back to the list
    else if (a === "entries" && !body.classList.contains("ent-on")) {
      for (const b of morePresses(tabNow())) click(HEADER[b]);
      click("[data-entab]");
    }
    drawMore();
    sync();
    schedule();
  }
  const setCls = (name, on) => {
    if (body.classList.contains(name) !== on) body.classList.toggle(name, on);
  };
  function sync() {
    if (!mq.matches) {
      setCls("ph-build", false);
      setCls("ph-players", false);
      return;
    } // a wide screen carries none of the phone's classes
    const t = tabNow();
    setCls("ph-build", t === "build");
    setCls("ph-players", t === "players");
    for (const b of $("phTabs").children) {
      const on = b.dataset.phTab === (moreOpen ? "more" : barTab(t));
      b.classList.toggle("on", on);
      b.setAttribute("aria-current", on ? "page" : "false");
    }
    setCls("ph-new", !!ctx.panel.newLineups?.()); // the Lineups button says NEW as the header's own does (new-lineups.js)
  }
  /** A tab press is the header's own control clicked, so every close, redraw and remembered place is the desktop's own. */
  function go(tab) {
    const cur = tabNow(),
      click = (sel) => document.querySelector(sel)?.click();
    if (tab === "more") {
      moreOpen = !moreOpen;
      drawMore();
      sync();
      return;
    }
    if (moreOpen) {
      moreOpen = false;
      drawMore();
    }
    if (tab === "gm" || tab === "cash") {
      if (cur === tab) window.scrollTo(0, 0);
      else act(tab);
      return;
    }
    if (tab === "build" || tab === "players") {
      sub = tab;
      if (cur === "build" || cur === "players") window.scrollTo(0, 0);
    }
    for (const b of tabPresses(cur, tab)) click(HEADER[b]); // every move shows only the new screen (phone-model.js tabPresses)
    sync();
    schedule();
  }

  function draw() {
    frame = 0;
    if (!mq.matches || !S.slate) return;
    sync();
    tuneOpt();
    tuneCard(S, ctx.when, from);
    if (body.classList.contains("ph-build")) {
      drawBuild(ctx, drawn, open);
      showBuilt();
    } else if (body.classList.contains("ph-players")) drawPlayers(ctx, drawn);
  }
  /** After Build on the Build screen (walkthrough 12-24: with Build settings open the result was screens below): once the build has answered, the button that opens
   *  its lineups is brought into view. A build that made nothing new (refused, stopped with none) leaves the page where it is, by its own message. */
  let buildWas = null;
  function showBuilt() {
    if (!buildWas || $("opt")?.querySelector('[data-op="build"]')?.disabled) return;
    const was = buildWas;
    buildWas = null;
    if (!(ctx.panel.built?.() ?? []).some((e) => !was.has(e.bid))) return;
    $("opt")?.querySelector(".opentab")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
  const schedule = () => {
    if (!frame && mq.matches) frame = requestAnimationFrame(draw);
  };

  /** The phone's own elements, made the first time the screen is narrow (a wide screen never gets them). */
  function make() {
    if (made) return;
    made = true;
    const root = document.createElement("section");
    root.id = "phone";
    root.innerHTML = `<div id="phBuild" class="ph-screen"></div><div id="phPlayers" class="ph-screen"><input id="phSearch" class="ph-search" type="search" placeholder="Search" autocomplete="off" enterkeyhint="search" aria-label="Search players"><div id="phChips" class="ph-chips"></div><div id="phCount" class="ph-count"></div><div id="phList" class="ph-list"></div></div>`;
    $("lineups").before(root);
    const news = $("phNews"); // the News strip, filled by news-col.js
    if (news) $("phPlayers").prepend(news);
    const sheet = document.createElement("div");
    sheet.id = "phMore";
    sheet.hidden = true;
    sheet.setAttribute("role", "menu");
    sheet.setAttribute("aria-label", "More screens");
    sheet.addEventListener("click", () => setTimeout(drawMore, 0)); // a theme press redraws the sheet's own marks
    body.append(sheet);
    const nav = document.createElement("nav");
    nav.id = "phTabs";
    nav.setAttribute("aria-label", "Board screens");
    nav.innerHTML = TABS.map(
      ([k, label, icon]) =>
        `<button type="button" data-ph-tab="${k}"><i aria-hidden="true">${icon}</i><span>${label}</span>${k === "lineups" ? '<b class="new-mark">NEW</b>' : ""}</button>`,
    ).join("");
    body.append(nav);
    const watch = (el, opts) =>
      el &&
      new MutationObserver(() => {
        tuneOpt();
        tuneCard(S, ctx.when, from);
        schedule();
      }).observe(el, opts);
    watch($("opt"), { childList: true });
    watch($("cnt"), { childList: true });
    watch($("card"), { childList: true });
    new MutationObserver(() => {
      sync();
      schedule();
    }).observe(body, { attributes: true, attributeFilter: ["class"] });
    wire();
  }
  /** A greyed button's reason is its title, which needs a hover: a tap on it shows the title as a note over the tab bar. phone.css lets the tap pass through a disabled button to what holds
   *  it, so the button is found under the finger, and the press goes no further (it would open the row the button sits in). */
  let whyTimer = 0;
  function sayWhy(e) {
    const note = $("phWhy");
    if (note) note.hidden = true;
    if (!mq.matches) return;
    const b = [...(e.target.querySelectorAll?.("button:disabled[title]") ?? [])].find((el) => {
      const r = el.getBoundingClientRect();
      return r.width && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    });
    if (!b?.title) return;
    e.stopPropagation();
    e.preventDefault();
    note.textContent = b.title;
    note.hidden = false;
    clearTimeout(whyTimer);
    whyTimer = setTimeout(() => (note.hidden = true), 5000);
  }
  function wire() {
    const why = document.createElement("div");
    why.id = "phWhy";
    why.hidden = true;
    why.setAttribute("role", "status");
    body.append(why);
    document.addEventListener("click", sayWhy, true);
    $("phSearch").addEventListener("click", (e) => e.stopPropagation()); // a tap into the box is not the "next click outside it" that empties it (filters.js clearSearchOnClick)
    $("phSearch").addEventListener("input", (e) => {
      const s = $("search");
      s.value = e.target.value;
      s.dispatchEvent(new Event("input", { bubbles: true }));
    });
    document.addEventListener(
      "click",
      (e) => {
        const m = e.target.closest?.("[data-dk-id]");
        if (m) from = m.dataset.phFrom ?? null;
        // the builds on hand when Build is pressed on the Build screen, so the new one is found and shown when it answers (showBuilt)
        const go = e.target.closest?.('#opt [data-op="build"]');
        if (go && !go.disabled && mq.matches && tabNow() === "build")
          buildWas = new Set((ctx.panel.built?.() ?? []).map((x) => x.bid));
      },
      true,
    );
    document.addEventListener("click", (e) => {
      if (!mq.matches) return;
      const t = e.target.closest?.(
        "[data-ph-tab],[data-ph-act],[data-ph-step],[data-ph-more],[data-ph-clearwork],[data-ph-clearf],[data-ph-fold],[data-card-rule],#phList [data-lslock]",
      );
      if (!t || t.disabled) return;
      const d = t.dataset;
      if (d.lslock)
        ctx.panel.rowClick(d.lslock, S.tab); // Late Optimize's lock on a Players row: a Lock at any spot, or a Started man at the position chip's slot, as the desktop's row lock
      else if (d.cardRule) {
        // the card's "+ Rule": the rule editor it opens is on the Build screen, whichever screen the card was opened from
        go("build");
        setTimeout(() => $("opt")?.querySelector(".lge")?.scrollIntoView({ block: "nearest" }), 100);
      } else if (d.phTab) go(d.phTab);
      else if (d.phAct) act(d.phAct);
      else if (d.phStep) stepCount(Number(d.phStep));
      else if (t.hasAttribute("data-ph-fold"))
        document.body.classList.toggle("ph-lopt"); // the Lineups tab's Sort, spot and select-all rows (phone.css)
      else if (d.phMore) {
        open[d.phMore] = !open[d.phMore];
        drawn.build = "";
        schedule();
      } else if (t.hasAttribute("data-ph-clearwork"))
        $("opt")?.querySelector('[data-op="clearwork"]')?.click(); // the panel's own Clear lineup
      else if (t.hasAttribute("data-ph-clearf")) {
        $("clearF")?.click();
        if (S.poolView !== "in") document.querySelector('#phChips [data-pview="in"]')?.click();
      } // the board's own Clear filters, then its own In (Clear filters keeps the view)
    });
  }

  function apply() {
    if (mq.matches) make();
    setCls("phone", mq.matches);
    if (!mq.matches) {
      sync();
      return;
    }
    drawn = { build: "", chips: "", list: "", count: "" };
    sync();
    schedule();
  }
  mq.addEventListener("change", apply);
  apply();
  return { draw: schedule, isPhone: () => mq.matches };
}
