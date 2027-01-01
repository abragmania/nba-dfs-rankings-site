/** DraftKings abbreviations that ESPN writes differently (confirmed against ESPN's roster endpoint 2026-10-29: it
 *  answers to "ny", "gs", "sa", "no", "utah", "wsh" and refuses "nop" and "uta"). Every other code is the same lower-cased.
 *  Here, not in server/espn, so the modules the public site carries can read ESPN's roster files too. */
export const DK_TO_ESPN = { NYK: "NY", GSW: "GS", SAS: "SA", NOP: "NO", UTA: "UTAH", WAS: "WSH" };
const ESPN_TO_DK = Object.fromEntries(Object.entries(DK_TO_ESPN).map(([dk, es]) => [es, dk]));
export const toEspnAbbr = (dk) => DK_TO_ESPN[dk] ?? dk;
export const espnToDk = (es) => ESPN_TO_DK[es] ?? es;
