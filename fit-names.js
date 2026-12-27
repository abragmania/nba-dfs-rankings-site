// Names that always fit their place: a name is drawn whole, and one too wide for its box is drawn in the next shorter way that fits, never cut. The width is measured on the page, so a badge beside a
// name, a narrow column or a wide font each take only what they need. An element asks for it with data-fit (his whole name); data-fit-last starts at the last name (the stage's large one).

/** The ways a name may be shown, longest first: whole, "N. Last", his last name, and a double name with its second half as a letter ("Gilgeous-A."). A suffix stays with the name. Pure. */
export function nameForms(name, { lastOnly = false } = {}) {
  const s = String(name ?? "").trim(),
    words = s.split(/\s+/),
    last = words.slice(1).join(" ") || s;
  const forms = [
    ...(lastOnly || words.length < 2 ? [] : [s, `${words[0][0]}. ${last}`]),
    last,
    last.replace(/-(\S)\S*$/, "-$1."),
  ];
  return [...new Set(forms)];
}

/** How small a name may go, against its own size, once its shortest form is still too wide. */
const SHRINK = [0.86, 0.74, 0.64];

const over = (el) => el.scrollWidth > el.clientWidth;
const shrink = (el) => {
  const size = parseFloat(getComputedStyle(el).fontSize);
  for (const k of SHRINK) {
    el.style.fontSize = `${((size * k) / parseFloat(getComputedStyle(document.documentElement).fontSize)).toFixed(3)}rem`;
    if (!over(el)) break;
  }
};

/** One list, one form (the iPad and phone lists): every data-fit name under root whole where all of them fit, else every one as "N. Last". A surname is never cut or dotted: one still too wide is drawn smaller. */
export function fitList(root) {
  const all = [...root.querySelectorAll("[data-fit]")];
  for (const el of all) {
    el.style.fontSize = "";
    if (el.textContent !== el.dataset.fit) el.textContent = el.dataset.fit;
  }
  if (!all.some(over)) return;
  for (const el of all) {
    const forms = nameForms(el.dataset.fit);
    el.textContent = /\s/.test(el.dataset.fit.trim()) ? forms[1] : forms[0];
  }
  for (const el of all.filter(over)) shrink(el);
}

/** Fits every data-fit name under root. Reads first and writes only the ones too wide, so a screen of names that fit costs one layout. */
export function fitNames(root) {
  const all = [...root.querySelectorAll("[data-fit]")];
  for (const el of all) {
    el.style.fontSize = "";
    const whole = nameForms(el.dataset.fit, { lastOnly: "fitLast" in el.dataset })[0];
    if (el.textContent !== whole) el.textContent = whole;
  }
  for (const el of all.filter(over)) {
    const forms = nameForms(el.dataset.fit, { lastOnly: "fitLast" in el.dataset }).slice(1);
    let fits = false;
    for (const f of forms) {
      el.textContent = f;
      if ((fits = !over(el))) break;
    }
    if (fits) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (forms.length > 1 || "fitLast" in el.dataset) el.textContent = nameForms(el.dataset.fit, { lastOnly: true })[0];
    for (const k of SHRINK) {
      el.style.fontSize = `${((size * k) / parseFloat(getComputedStyle(document.documentElement).fontSize)).toFixed(3)}rem`;
      if (!over(el)) break;
    }
  }
}
