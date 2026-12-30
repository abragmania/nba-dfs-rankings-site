// Names in their place: a name is drawn whole at full size, and one too wide for its box in the next shorter way that fits, ending in dots where none does. The width is measured on the page, so a badge beside a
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

/** The share of a list that may be too wide before the whole list goes to "N. Last": a few long names never change the others (Adam 11:19 AM 12-30). */
export const FEW = 0.12;

const over = (el) => el.scrollWidth > el.clientWidth;
const dots = (el, on) => {
  el.style.textOverflow = on ? "ellipsis" : "";
};

/** One list: every name whole and full size, and only a man too long for his place as "N. Last"; where more than a few are too long, every one as "N. Last". One still too wide ends in dots, never smaller. */
export function fitMen(all) {
  for (const el of all) {
    dots(el, false);
    if (el.textContent !== el.dataset.fit) el.textContent = el.dataset.fit;
  }
  const cut = all.filter(over);
  if (!cut.length) return;
  for (const el of cut.length > Math.max(1, all.length * FEW) ? all : cut) {
    const forms = nameForms(el.dataset.fit);
    el.textContent = /\s/.test(el.dataset.fit.trim()) ? forms[1] : forms[0];
  }
  for (const el of all.filter(over)) dots(el, true);
}
export const fitList = (root) => fitMen([...root.querySelectorAll("[data-fit]")]);

/** Fits every data-fit name under root on its own, in the longest form that fits; none fitting, his last name ends in dots at full size. Reads first and writes only the ones too wide. */
export function fitNames(root) {
  const all = [...root.querySelectorAll("[data-fit]")];
  const formsOf = (el) => nameForms(el.dataset.fit, { lastOnly: "fitLast" in el.dataset });
  for (const el of all) {
    dots(el, false);
    const whole = formsOf(el)[0];
    if (el.textContent !== whole) el.textContent = whole;
  }
  for (const el of all.filter(over)) {
    const fits = formsOf(el)
      .slice(1)
      .some((f) => {
        el.textContent = f;
        return !over(el);
      });
    if (fits) continue;
    el.textContent = nameForms(el.dataset.fit, { lastOnly: true })[0];
    dots(el, true);
  }
}
