// The page's own rows for the pull dropdown's Sources section (Lock, Projection, Numbers; the stamps are the status read's rows, foot-sections.js sourcesSection) and the short
// problem badges that stay in the main view (badgeHtml). The old "Sources and pull times" list at the page foot is gone (Adam 12-01). Pure strings, tested in node.
import { esc } from "./board-util.js?v=511d13a6e41b";

const projWord = (s) =>
  s.proj_source === "ours"
    ? "Ours (our minutes x DK/min)"
    : s.proj_source === "twogun"
      ? "TwoGun's, as pulled"
      : "unknown";

/** Rows of [label, value, problem?] from the stamp texts already formatted by the page. */
export function sourceRows({ board, injuries, pulled, lock, slate, numbers }) {
  const miss = "missing";
  const rows = [
    ["Board", board ?? miss, board == null],
    ["Injuries", injuries ?? miss, injuries == null],
    ["Pulled", pulled ?? miss, pulled == null],
    ["Lock", lock ?? miss, lock == null],
  ];
  if (slate?.proj_source)
    rows.push([
      "Projection",
      slate.proj_problem ? `${projWord(slate)} · problem: ${slate.proj_problem}` : projWord(slate),
      Boolean(slate.proj_problem),
    ]);
  if (numbers) rows.push(["Numbers", numbers, false]);
  return rows;
}

/** The teams none of whose men has minutes of ours tonight: their engine failed (min_failed on their rows) or no injury feed can judge them. */
export const noMinutesTeams = (s) =>
  [
    ...new Set([...(s?.players ?? []).filter((p) => p?.min_failed).map((p) => p.team), ...(s?.blind_teams ?? [])]),
  ].sort();

/** The short problem badges that stay in the main view, in the top bar, so a few words each: the detail is the hover text. teams: noMinutesTeams; none
 *  named means the whole engine is out. */
export function badgeHtml({ injuriesMissing = false, projProblem = "", teams = [] } = {}) {
  const whose = teams.length > 1 ? `: ${teams.length} teams` : teams.length ? `: ${teams[0]}` : "";
  const b = (text, title) => `<span class="pbadge" title="${esc(title)}">${esc(text)}</span>`;
  return [
    injuriesMissing ? b("Injuries: report time missing", "The TwoGun board row carries no injury report time") : "",
    projProblem ? b(`Our minutes missing${whose}`, projProblem) : "", // plain words: our engine gave no minutes, so projections are blank
  ]
    .filter(Boolean)
    .join("");
}
