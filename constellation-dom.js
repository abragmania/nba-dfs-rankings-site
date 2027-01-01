// The Constellation tab's motion and node-keeping helpers (Adam 2:56 PM 12-11: dynamic, tasteful, fast, never laggy). Browser only. Every motion checks prefers-reduced-motion first and is skipped when it is on;
// nodes are KEPT between draws (keyed by the man), so a card that stops fitting fades to grey by a CSS transition on its class, and a list that reorders glides (FLIP) instead of jumping.

export const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Sets a node's managed classes: the previous managed ones off, the new on; classes the node got otherwise (an entering animation's) are left alone. */
function manage(n, base, cls) {
  const was = n._m ?? [],
    now = [...String(base).split(" "), ...String(cls ?? "").split(" ")].filter(Boolean);
  for (const c of was) if (!now.includes(c)) n.classList.remove(c);
  for (const c of now) if (!n.classList.contains(c)) n.classList.add(c);
  n._m = now;
}

/**
 * Keeps `box`'s children as `items` ({ key, inner, cls, rs, style, attrs }) in order: a node is made once per key (class `enter` plays its entrance), its inner html is set again only when it differs,its
 * state classes and its `.rs` (reasons) change in place, nodes no longer wanted are removed, and the ones that moved glide to their new place (FLIP, 300 ms) unless motion is reduced.
 * Options: tag, base (the node's class), glide (false: no FLIP), enter (the entrance class). Returns the nodes by key.
 */
export function keyed(box, items, { tag = "div", base = "", glide = true, enter = "enter" } = {}) {
  const old = new Map([...box.children].map((n) => [n.dataset.k, n]));
  const before = glide && !reduced() ? new Map([...old].map(([k, n]) => [k, n.getBoundingClientRect()])) : null;
  const made = new Map();
  let at = 0;
  for (const it of items) {
    let n = old.get(it.key);
    if (n) old.delete(it.key);
    else {
      n = document.createElement(tag);
      n.dataset.k = it.key;
      n.innerHTML = it.inner;
      n._sig = it.inner;
      if (enter && !reduced()) {
        n.classList.add(enter);
        n.addEventListener("animationend", () => n.classList.remove(enter), { once: true });
      }
    }
    if (n._sig !== it.inner) {
      n.innerHTML = it.inner;
      n._sig = it.inner;
      delete n.dataset.rs;
    } // the static html itself is the signature: a figure that changes (the cash score arriving) is redrawn, a node that stays the same is left alone
    manage(n, base, it.cls);
    if (it.style !== undefined && n.getAttribute("style") !== it.style) n.setAttribute("style", it.style);
    for (const [a, v] of Object.entries(it.attrs ?? {}))
      if (n.getAttribute(a) !== String(v)) n.setAttribute(a, String(v));
    const rs = n.querySelector(".rs");
    if (rs && n.dataset.rs !== (it.rs ?? "")) {
      rs.innerHTML = it.rs ?? "";
      n.dataset.rs = it.rs ?? "";
    }
    if (box.children[at] !== n) box.insertBefore(n, box.children[at] ?? null);
    made.set(it.key, n);
    at++;
  }
  for (const n of old.values()) n.remove();
  if (before)
    for (const [k, n] of made) {
      const a = before.get(k);
      if (!a) continue;
      const b = n.getBoundingClientRect(),
        dx = a.left - b.left,
        dy = a.top - b.top;
      if (Math.abs(dx) < 2 && Math.abs(dy) < 2) continue;
      if (b.bottom < 0 || b.top > innerHeight) continue; // off screen: no need to glide
      n.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }], {
        duration: 300,
        easing: "cubic-bezier(.2,.7,.2,1)",
      });
    }
  return made;
}

/** A number that counts to its new value (350 ms), never from nothing: el keeps its last shown value. fmt makes the text. */
export function tween(el, to, fmt) {
  if (!el) return;
  const from = Number.isFinite(el._v) ? el._v : to;
  el._v = to;
  cancelAnimationFrame(el._raf);
  if (!Number.isFinite(to) || from === to || reduced()) {
    el.textContent = Number.isFinite(to) ? fmt(to) : "—";
    return;
  }
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / 350),
      e = 1 - (1 - k) ** 3;
    el.textContent = fmt(from + (to - from) * e);
    if (k < 1) el._raf = requestAnimationFrame(step);
  };
  el._raf = requestAnimationFrame(step);
}

/** Once, on a node: the class plays its animation and goes. */
export function pulse(n, cls = "pulse") {
  if (!n || reduced()) return;
  n.classList.remove(cls);
  void n.offsetWidth;
  n.classList.add(cls);
  n.addEventListener("animationend", () => n.classList.remove(cls), { once: true });
}

/**
 * A copy of `src` is taken at once (before the draw that may remove it) and returns land(star): the copy flies to the middle of the star (420 ms) and the star pulses as it lands; with motion
 * reduced, or no room to fly, the star just lights. land must be called once.
 */
export function flyFrom(src) {
  if (!src || reduced()) return (star) => pulse(star);
  const a = src.getBoundingClientRect();
  if (!a.width) return (star) => pulse(star);
  const g = src.cloneNode(true);
  g.classList.remove("enter", "off");
  g.classList.add("cv-fly");
  g.removeAttribute("data-k");
  Object.assign(g.style, {
    position: "fixed",
    left: `${a.left}px`,
    top: `${a.top}px`,
    width: `${a.width}px`,
    height: `${a.height}px`,
    margin: "0",
    zIndex: "999",
    pointerEvents: "none",
    transformOrigin: "50% 50%",
    transform: "none",
  });
  document.body.appendChild(g);
  return (star, home = null) => {
    // home: where the star will be once the view has zoomed back out (its rect then), when it is on the move
    const b = home ?? star?.getBoundingClientRect();
    if (!b?.width) {
      g.remove();
      return pulse(star);
    }
    const dx = b.left + b.width / 2 - (a.left + a.width / 2),
      dy = b.top + b.height / 2 - (a.top + a.height / 2),
      sc = Math.max(0.2, Math.min(1, b.width / a.width));
    const done = () => {
      g.remove();
      pulse(star);
    };
    const an = g.animate(
      [
        { transform: "none", opacity: 1 },
        { transform: `translate(${dx}px,${dy}px) scale(${sc})`, opacity: 0.2 },
      ],
      { duration: 520, easing: "cubic-bezier(.55,0,.25,1)" },
    );
    an.onfinish = done;
    an.oncancel = done;
  };
}
