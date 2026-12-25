// The one copy of the finite-number check. In server/board because the app serves the page only this folder; a leaf so the standings pass can read it without figures.js.

/** A finite number. */
export const isNum = (v) => typeof v === "number" && Number.isFinite(v);
