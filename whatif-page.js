// One screen's temporary what-if layer in the page (Adam 2:03-2:15 PM 12-07; each screen its own since 1:59 PM 12-16): the Cash ranks' Out and the Constellation tab's If he sits each make one, and
// nothing else on the page reads either. The men sitting live in this page's memory only, one list per slate: never sent to any save route, never in a file, gone on a reload (and so on an app
// restart). players() is the board with them laid on (whatif-layer.js on the Console's own engine). The Console's inputs (GET /console) are read here once for the board's rows as they stand, and again
// when those rows move while a man sits; a failed read is said, never taken as none.
// The Constellation tab's If he plays (Adam 2:55 PM 12-17) is a change in the same list, for a man Out on the board.
import { toggleOut, toggleIn, layerOverlay, applyOverlay } from "./whatif-layer.js?v=a57bb0a09f03";

/**
 * deps: { api, slate() (the slate on show), pull() (its pull key: the inputs are read again on a new pull), players() (the board's own rows), onChange() (redraw that screen: a click on it, or a read
 * landing) }. Returns { players(), changes(), set(list), toggleOut(id), toggleIn(id), load(fresh), waiting(), problems() }.
 */
export function createWhatifLayer({ api, slate, pull, players, onChange }) {
  const NONE = [];
  const lists = new Map(); // slate -> changes
  let read = { key: null, rows: null, inputs: null, scen: null, err: null }, // rows: the board's own rows as they stood when the read was asked for
    loading = null,
    memo = { src: null, ver: -1, out: null },
    ver = 0,
    overlay = { men: new Map(), problems: [] };
  const changes = () => lists.get(slate()) ?? NONE;
  const keyNow = () => `${slate()}|${pull() ?? ""}`;
  /** The Console's inputs for the slate and pull on show, read once (and again on a new pull); never rejects: a failure is kept and said. fresh: read again whatever is held (the screen has just been
   *  opened, and his Console work may have moved since), the layer standing on the old read until the new one lands. */
  function load(fresh = false) {
    if (!fresh && read.key === keyNow() && (read.inputs || read.err)) return Promise.resolve(read);
    if (loading?.key === keyNow()) return loading.p;
    const key = keyNow(),
      rows = players();
    const p = api(`/api/slate/${encodeURIComponent(slate())}/console`)
      .then(
        (out) => ({ key, rows, inputs: out.inputs, scen: out.scenarios, err: null }),
        (e) => ({ key, rows, inputs: null, scen: null, err: e.message }),
      )
      .then((r) => {
        if (loading?.key === key) loading = null;
        if (key !== keyNow()) return r;
        read = r;
        rework();
        onChange();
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
      overlay = { men: new Map(), problems: read.err ? [`the Console's inputs could not be read (${read.err})`] : [] };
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
  /** The whole list at once, with no redraw (the caller is drawing). */
  function set(next) {
    if (JSON.stringify(next) === JSON.stringify(changes())) return;
    lists.set(slate(), next);
    rework();
    if (next.length && read.key !== keyNow()) load();
  }
  /** The board's rows with the layer on (the same array when no change is on); kept until the rows or the layer change. */
  function layered() {
    const src = players();
    if (!changes().length) return src;
    // a new pull, or the board's rows moved since the inputs were read (news and his own work move them with no new pull, and may have done so before anyone sat): read again, the old layer standing
    // until the new read lands
    if (read.key !== keyNow() || read.rows !== src) load(true);
    if (memo.src !== src || memo.ver !== ver) {
      if (memo.src !== src) rework();
      memo = { src, ver, out: applyOverlay(src, overlay) };
    }
    return memo.out;
  }
  return {
    players: layered,
    changes,
    set,
    load,
    toggleOut(id) {
      set(toggleOut(changes(), String(id)));
      onChange();
    },
    toggleIn(id) {
      set(toggleIn(changes(), String(id)));
      onChange();
    },
    /** A man sits and the inputs his team is re-worked from are still being read. */
    waiting: () => changes().length > 0 && read.key !== keyNow(),
    problems: () => (changes().length ? overlay.problems : []),
  };
}
