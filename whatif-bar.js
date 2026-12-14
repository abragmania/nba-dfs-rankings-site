// The page's temporary what-if layer and its banner (Adam 2:03-2:15 PM 12-07). The changes live in this page's memory only, one list per slate: never sent to any save route, never in a file,
// gone on a reload (and so on an app restart). While a list is on, the Player list, the cash ranks, the player panel and the optimizer read the board through players() (whatif-layer.js on the
// Console's own engine), every build sends the list so the server re-works it (server/slate/whatif-temp.js) and says so on the build, and a banner across the top of every tab names each change
// with its x and a Clear all. The Console's inputs (GET /console) are read here once per pull for the layer and for the cash ranks' steadiness; a failed read is said, never taken as none.
import { esc } from "./board-util.js";
import { toggleOut, setStart, dropChange, changeWords, layerOverlay, applyOverlay } from "./whatif-layer.js";

/** The banner's html: plain words naming each change with its x, problems after them, Clear all at the right; "" with no change. Pure. */
export function bannerHtml(words, problems = []) {
  if (!words.length) return "";
  const items = words
    .map(
      (w, i) =>
        `<span class="wi-item">${esc(w)}<button class="wi-x" data-wix="${i}" title="Take this what-if off" aria-label="Take off: ${esc(w)}">×</button></span>`,
    )
    .join("");
  const bad = problems.length
    ? `<span class="wi-bad" title="${esc(problems.join("; "))}">${problems.length} not worked: ${esc(problems[0])}${problems.length > 1 ? "…" : ""}</span>`
    : "";
  return `<span class="wi-lead">What-if, not the real board:</span>${items}${bad}<span class="grow"></span><button class="wi-clear" data-wiclear="1">Clear what-ifs</button>`;
}

/**
 * deps: { api, el (the banner's element), slate() (the slate on show), pull() (its pull key: the inputs are read again on a new pull), players() (the board's own rows), toast, onChange(byHim) (redraw
 * the rows and the panel; byHim: his own click, never a read landing) }. Returns { players(), byId(), changes(), on(), toggleOut(id), start(id, forId), inputs(), inputsErr(), load(), draw() }.
 */
export function createWhatifBar({ api, el, slate, pull, players, toast, onChange }) {
  const lists = new Map(); // slate -> changes
  let read = { key: null, inputs: null, scen: null, err: null, at: null },
    loading = null,
    memo = { src: null, ver: -1, out: null, byId: null },
    ver = 0,
    overlay = { men: new Map(), problems: [] };
  const changes = () => lists.get(slate()) ?? [];
  const keyNow = () => `${slate()}|${pull() ?? ""}`;
  /** The Console's inputs for the slate and pull on show, read once (and again on a new pull); never rejects: a failure is kept and said. */
  function load() {
    if (read.key === keyNow() && (read.inputs || read.err)) return Promise.resolve(read);
    if (loading?.key === keyNow()) return loading.p;
    const key = keyNow(),
      name = slate();
    const p = api(`/api/slate/${encodeURIComponent(name)}/console`)
      .then(
        (out) => ({ key, inputs: out.inputs, scen: out.scenarios, err: null, at: Date.now() }),
        (e) => ({ key, inputs: null, scen: null, err: e.message, at: Date.now() }),
      )
      .then((r) => {
        if (key === keyNow()) {
          read = r;
          rework();
          onChange(false);
        }
        loading = null;
        return r;
      });
    loading = { key, p };
    return p;
  }
  function rework() {
    ver++;
    const list = changes();
    if (!list.length) {
      overlay = { men: new Map(), problems: [] };
      return;
    }
    if (!read.inputs) {
      overlay = {
        men: new Map(),
        problems: [`the Console's inputs ${read.err ? `could not be read (${read.err})` : "are not read yet"}`],
      };
      return;
    }
    const byId = new Map(players().map((p) => [String(p.dk_id), p]));
    try {
      overlay = layerOverlay(read.inputs, read.scen, list, {
        teamOf: (id) => byId.get(id)?.team ?? null,
        nowMs: Date.now(),
      });
    } catch (e) {
      overlay = { men: new Map(), problems: [`the engine could not work it (${e.message})`] };
      console.error("what-if layer:", e);
    }
  }
  function set(next) {
    lists.set(slate(), next);
    rework();
    draw();
    onChange(true); // true: his own click, so the ranks may mark the rows that moved
    if (next.length && !read.inputs) load();
  }
  const nameOf = (id) => {
    const p = players().find((x) => String(x.dk_id) === id);
    return p
      ? p.name
          .split(" ")
          .filter((w) => !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w))
          .at(-1)
      : id;
  };
  function draw() {
    const html = bannerHtml(changeWords(changes(), nameOf), changes().length ? overlay.problems : []);
    el.innerHTML = html;
    el.hidden = !html;
    document.body.classList.toggle("wi-on", Boolean(html));
  }
  el.addEventListener("click", (e) => {
    const x = e.target.closest("[data-wix]"),
      all = e.target.closest("[data-wiclear]");
    if (x) set(dropChange(changes(), Number(x.dataset.wix)));
    else if (all) {
      set([]);
      toast?.("What-ifs cleared: the real board is back.");
    }
  });
  /** The board's rows with the layer on (the same array when no change is on); kept until the rows or the layer change. */
  function layered() {
    const src = players();
    if (!changes().length) return src;
    if (read.key !== null && read.key !== keyNow()) {
      load();
    } // a new pull: the inputs are read again, the old layer stands meanwhile
    if (memo.src !== src || memo.ver !== ver) {
      if (memo.src !== src) rework();
      memo = { src, ver, out: applyOverlay(src, overlay), byId: null };
    }
    return memo.out;
  }
  return {
    players: layered,
    byId: () => {
      const ps = layered();
      if (ps === players()) return null;
      if (!memo.byId) memo.byId = new Map(ps.map((p) => [p.dk_id, p]));
      return memo.byId;
    },
    changes,
    on: () => changes().length > 0,
    inputs: () => (read.key === keyNow() ? read.inputs : null),
    inputsErr: () => (read.key === keyNow() ? read.err : null),
    load,
    draw,
    toggleOut: (id) => set(toggleOut(changes(), String(id))),
    start: (id, forId) => set(setStart(changes(), String(id), String(forId))),
    problems: () => (changes().length ? overlay.problems : []),
  };
}
