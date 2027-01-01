// Puts the Entries page's new HTML on the page. Its cards (up to 150 of them) stand in a box marked data-parts, each with its own data-part: one
// that reads the same stays where it is, with the size and the pictures the browser has of it, and only one that changed is made again.
// Everything else is replaced whole.

/** The cards of the box as next has them, in its order. */
function sync(box, next) {
  const want = [...next.children],
    names = new Set(want.map((el) => el.dataset.part)),
    have = new Map();
  for (const el of [...box.children])
    if (names.has(el.dataset.part) && !have.has(el.dataset.part)) have.set(el.dataset.part, el);
    else el.remove();
  let at = box.firstElementChild;
  for (const el of want) {
    const old = have.get(el.dataset.part),
      same = old?.isEqualNode(el);
    const here = old != null && old === at;
    if (here) at = old.nextElementSibling;
    if (same && here) continue;
    if (!same) old?.remove();
    box.insertBefore(same ? old : el, at);
  }
}

/** root's inside becomes html. */
export function patch(root, html) {
  const made = document.createElement("template");
  made.innerHTML = html;
  const boxOf = (el) => [...el.children].find((c) => c.dataset.parts !== undefined), // a template's content never matches :scope
    box = boxOf(root),
    next = boxOf(made.content);
  if (!box || box.dataset.parts !== next?.dataset.parts) {
    root.replaceChildren(made.content);
    return;
  }
  for (const n of [...root.childNodes]) if (n !== box) n.remove();
  sync(box, next);
  const all = [...made.content.childNodes],
    at = all.indexOf(next);
  box.before(...all.slice(0, at));
  box.after(...all.slice(at + 1));
}
