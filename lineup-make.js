// The lineup proposals maker: makeProposals, which turns the lineup claims into the Out and starter proposals, moved out of lineup-proposals.js.
import {
  OFFICIAL_KEY,
  ORDER,
  LABEL,
  withFreshness,
  keptWords,
  staleOf,
  isNum,
  isObj,
  tgMin,
  hashOf,
  mins,
  sourceTime,
  labelsOf,
  unknownStatus,
  statusWords,
  claimsFor,
  outVsFive,
  idsOf,
  settledFive,
  fiveSinceMs,
  OLD_FIVE,
  conflictRow,
  contestedRow,
  checkRow,
  isAuto,
  autoPlan,
} from "./lineup-proposals.js?v=cfeaf5e45cf6";

/**
 * { proposals, conflicts, stale }. `latest`: latest.json; `players`: the slate's rows (dk_id, name, minutes, base_minutes); `view`: see the top; `nowMs`: the clock.
 * Each proposal: { id, kind, team, player: { id, name } (the first man), players?: [the men to start], bench?: [{ id, name }], text, sources: [{ key, label, at, lineup, detail }],
 * twogun: { minutes }, actions: [{ fn: "setRole", team, id, role: "out" } | { fn: "setStarters", team, starters: [id], bench: [id] }], noApply?, nearApply?, signature }.
 */
export function makeProposals({ latest: latestIn, players, view = null, nowMs = Date.now() }) {
  const none = { proposals: [], conflicts: [], stale: null };
  if (!isObj(latestIn?.teams) || !Array.isArray(players) || !isObj(view)) return none;
  const latest = withFreshness(latestIn, nowMs);
  const slate = latest.slate ?? "",
    byId = new Map(players.map((p) => [String(p.dk_id), p]));
  const stale = staleOf(latest, nowMs);
  const nameOf = (id, fallback) => byId.get(id)?.name ?? fallback ?? "a player not on this slate"; // never a raw id in the words (G62: said, not dropped)
  const proposals = [],
    conflicts = [],
    stuck = [];
  for (const team of Object.keys(latest.teams)) {
    const v = view[team];
    if (!v) continue;
    const claims = claimsFor(latest, team),
      consoleOut = new Set(v.outs ?? []),
      roles = v.roles ?? {};
    const undone = new Set(
      Object.values(v.news ?? {})
        .filter((e) => e?.state === "undone")
        .flatMap((e) => (e.men ?? []).filter((m) => m.kind === "out").map((m) => String(m.id))),
    );
    const marks = v.marks ?? {},
      markedOut = new Set(marks.out ?? []),
      standing = Object.entries(marks.standing ?? {}),
      markedS = new Set([...(marks.s ?? []), ...standing.filter(([, m]) => m.role === "starter").map(([id]) => id)]),
      typed = new Set(marks.typed ?? []),
      markedIn = new Set(marks.in ?? []);
    const settled = settledFive(latest, team);
    let q = settled.first;
    if (q.conflict) {
      // the confirmed fives differ and no two agree: the team's five cannot be told
      conflicts.push(conflictRow(slate, team, latest, q.conflict, []));
      continue;
    }
    // Fresh sources that clash on a man flag him alone, with both claims; he is neither Out nor started, and the team's other proposals go on (Adam 11-13).
    const clash = outVsFive(claims),
      contested = new Set(clash.map((c) => c.id));
    for (const c of clash)
      conflicts.push(
        contestedRow(slate, team, c, nameOf(c.id, c.outs[0].name), roles[c.id] === "starter" && !consoleOut.has(c.id)),
      );
    const without = (x) => ({
      ...x,
      q: new Set([...x.q].filter((id) => !contested.has(id))),
      five: new Set([...x.five].filter((id) => !contested.has(id))),
    });
    q = without(q);
    for (const [id, cl] of claims.out) {
      if (contested.has(id)) continue;
      const p = byId.get(id),
        typedProj = isNum(p?.ovr?.projection) && v.appliedTo?.[id] !== p.ovr.projection; // his own number, not one an Apply wrote
      if (
        consoleOut.has(id) ||
        !(v.min?.[id] > 0 || (roles[id] !== undefined && (typed.has(id) || typedProj || markedS.has(id))))
      )
        continue; // the console has him out, or does not know him, or he is on no minutes with nothing of Adam's holding a number or an S up
      if (markedIn.has(id)) continue; // he put him back in himself: no Out
      const sources = [
        ...new Map(
          cl.map((c) => [
            c.key,
            {
              key: c.key,
              label: LABEL[c.key],
              at: c.at,
              lineup: c.lineup,
              detail: c.detail,
              ...(c.held ? { kept: keptWords(latest, c.key, latest.teams?.[team]?.[c.key]) } : {}),
            },
          ]),
        ).values(),
      ].sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key));
      const name = nameOf(id, cl[0].name),
        near = cl.some((c) => c.near);
      proposals.push({
        id: `${slate}|${team}|out|${id}`,
        kind: "out",
        team,
        player: { id, name },
        text: `${labelsOf(sources)}: Out: ${name}${typed.has(id) || typedProj || markedS.has(id) ? ` — overrides your ${[typed.has(id) || typedProj ? "typed numbers" : "", markedS.has(id) ? "S" : ""].filter(Boolean).join(" and ")}` : ""}${
          sources.some((x) => x.kept)
            ? ` (${sources
                .filter((x) => x.kept)
                .map((x) => x.kept)
                .join("; ")})`
            : ""
        }`, // an override of his own marks is said in the row, not left to the hover
        detail: `TwoGun still has him at ${mins(tgMin(p))} min`,
        sources,
        twogun: { minutes: tgMin(p) ?? null },
        actions: [{ fn: "setRole", team, id, role: "out" }],
        ...(near
          ? {
              nearApply:
                "the source's name for him matched only nearly, so it is not made by itself; check him by hand",
            }
          : {}),
        signature: JSON.stringify({ kind: "out", id, s: sources.map((s) => [s.key, s.detail]) }),
      });
    }
    // A page with a man not matched to a slate player is left out of the vote when two clean pages remain, and the check says so; with fewer it refuses (G62).
    if (settled.dropped) {
      conflicts.push(
        checkRow(
          slate,
          team,
          "unmatched",
          `${team}: ${settled.dropped.pages.map((k) => LABEL[k]).join(" + ")}'s lineup left out of the vote (${settled.dropped.names.join(", ")} not matched to a slate player); the other pages decide.`,
          settled.dropped.names,
        ),
      );
      q = without(settled.q);
    }
    const usedMen = q.used.flatMap((k) => latest.teams[team][k].men);
    const unmatched = [...new Set(usedMen.filter((m) => m.id == null).map((m) => m.name))];
    const unknown = [...new Set(usedMen.filter(unknownStatus).map((m) => `${m.name} (${statusWords(m.status)})`))];
    if (unmatched.length)
      conflicts.push(
        checkRow(
          slate,
          team,
          "unmatched",
          `${team}: ${unmatched.join(", ")} in a lineup ${unmatched.length > 1 ? "are" : "is"} not matched to a slate player; no start proposed.`,
          unmatched,
        ),
      );
    if (unknown.length)
      conflicts.push(
        checkRow(
          slate,
          team,
          "unknown",
          `${team}: ${unknown.join(", ")} in a lineup ${unknown.length > 1 ? "have" : "has"} a status that was not recognised; no start proposed.`,
          unknown,
        ),
      );
    if (unmatched.length || unknown.length) continue;
    // Of his role marks, those the five is not newer than still hold against it; a time not known leaves the mark standing (as console-tier.js flipWins).
    const since = fiveSinceMs(latest, team, q.used),
      held = standing.filter(([, m]) => !(Number.isFinite(m.at) && since !== null && m.at < since)),
      holdsS = [...(marks.s ?? []), ...held.filter(([, m]) => m.role === "starter").map(([id]) => id)],
      benched = new Set([...(marks.benched ?? []), ...held.filter(([, m]) => m.role !== "starter").map(([id]) => id)]);
    if (holdsS.some((id) => !q.five.has(id))) continue; // a man he marked S is not in the sources' five: their five contradicts his mark
    const hardOut = (id) => consoleOut.has(id) || markedOut.has(id) || (claims.out.has(id) && !contested.has(id));
    const outNow = (id) => hardOut(id) || contested.has(id); // a contested man is neither started nor benched here, unless the five is short and a man fills in (below)
    // A disputed man leaves the five short: the open place goes to the man the engine starts there (view.fills: console-tier.js tierFive, the one rule on it), never to another pick of the bar's; the disputed man goes to the bench.
    const idFive = [...q.five];
    // A man he put back in (a mark, or a news Out he undid) plays in the engine though a source claims him Out (engine.js whoIsGone putIn): he counts as playing and may fill.
    const putBack = (id) => markedIn.has(id) || undone.has(id);
    // The engine's five leaves out every man a source claims Out, put back or not (fiveFor), so the open places are counted that way; a put-back man may then be a fill by his place on the chart.
    const live = [...q.five].filter(
      (id) => !consoleOut.has(id) && !markedOut.has(id) && !contested.has(id) && !claims.out.has(id),
    ).length;
    // The engine's man is used only when the console's inputs were built from this very read (view.orderAt = the read's generated_at), never an older one (a page that loaded its inputs earlier), and only when the engine used the pages' five.
    const fillsOk = Array.isArray(v.fills) && v.orderAt != null && v.orderAt === latest.generated_at;
    const engineNo =
      v.five && v.five.applied === false
        ? `the engine did not use this five${v.five.why ? ` (${v.five.why})` : ""}`
        : null;
    const short = contested.size > 0 && live < 5;
    // a man a source has since ruled Out, or he has benched, is never started: his place waits for the engine's next answer
    const cannot = (id) => hardOut(id) && !(putBack(id) && !consoleOut.has(id) && !markedOut.has(id));
    const fill =
      short && fillsOk && !engineNo
        ? v.fills
            .map(String)
            .filter((id) => roles[id] !== undefined && !contested.has(id) && !cannot(id) && !benched.has(id))
        : [];
    const s = {
      team,
      ids: [...contested].filter((id) => roles[id] === "starter" && !consoleOut.has(id) && !markedOut.has(id)),
      why: Array.isArray(v.fills)
        ? fillsOk
          ? engineNo
          : OLD_FIVE
        : "the console has no five of the engine's for this team",
      old: Array.isArray(v.fills) && !fillsOk,
      head: Boolean(v.five?.applied),
      skip: false,
    };
    if (short) stuck.push(s);
    if (fill.length) q = { ...q, q: new Set([...q.q, ...fill]), five: new Set([...q.five, ...fill]) };
    // A man he sent to the bench or out of the rotation is never proposed to start.
    const incoming = [...q.q]
      .filter(
        (id) =>
          roles[id] !== undefined && roles[id] !== "starter" && (!outNow(id) || fill.includes(id)) && !benched.has(id),
      )
      .sort((a, b) => (v.min?.[b] ?? 0) - (v.min?.[a] ?? 0) || a.localeCompare(b));
    if (!incoming.length) {
      s.why ??= fill.length
        ? "the man to fill the place already starts in the console"
        : "the engine names no man free to fill the place";
      continue;
    }
    const missing = Object.entries(roles)
      .filter(([id, r]) => r === "starter" && !hardOut(id) && (fill.length || !contested.has(id)) && !q.five.has(id))
      .map(([id]) => id)
      .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
    if (missing.some((id) => typed.has(id))) {
      s.why ??= `his typed numbers on ${missing
        .filter((id) => typed.has(id))
        .map((id) => nameOf(id))
        .join(", ")} hold the five`;
      continue;
    } // the five would bench a man whose numbers he typed: his mark wins
    if (
      Object.entries(roles).filter(([id, r]) => r === "starter" && !outNow(id) && q.five.has(id)).length +
        incoming.length >
      5
    ) {
      s.why ??= "starting the fill would leave six starters";
      continue;
    } // never a start with no one going to the bench
    if (missing.length && missing.length !== incoming.length) {
      conflicts.push(
        conflictRow(
          slate,
          team,
          latest,
          `the console starts ${missing.map((id) => nameOf(id)).join(", ")}, not in the five, and ${incoming.length} men are to start`,
          missing,
        ),
      );
      s.skip = true; // this team already has a row with its reason
      continue;
    }
    const named = fill.length ? [...idFive, ...incoming] : incoming;
    // the fresh pages that have a fill man in their own five; with every man to start on one, they are the sources behind the start, else the pages naming the agreed men are
    const pagesOf = (id) => (fill.includes(id) ? (claims.five.get(id) ?? []) : []),
      onPages = [...new Map(incoming.flatMap(pagesOf).map((c) => [c.key, c])).values()],
      allNamed = onPages.length > 0 && incoming.every((id) => pagesOf(id).length);
    const sources = allNamed
      ? onPages.map((c) => ({ key: c.key, label: LABEL[c.key], at: c.at, lineup: c.lineup, detail: null }))
      : q.used
          .filter((k) => named.some((id) => idsOf(latest.teams[team][k]).has(id)))
          .map((k) => ({
            key: k,
            label: LABEL[k],
            at: sourceTime(latest, k),
            lineup: latest.teams[team][k].confirmed ? "confirmed" : "projected",
            detail: null,
          }));
    const word = sources.every((s) => s.lineup === "confirmed")
      ? "confirmed"
      : sources.some((s) => s.lineup === "confirmed")
        ? "one confirmed"
        : "projected";
    const allFill = fill.length > 0 && incoming.every((id) => fill.includes(id));
    const ins = incoming.map((id) => ({ id, name: nameOf(id) })),
      outs = missing.map((id) => ({ id, name: nameOf(id) }));
    const tg = incoming.map((id) => mins(tgMin(byId.get(id)))).join(", ");
    const benchWords = outs.length ? ` · Bench: ${outs.map((m) => m.name).join(", ")}` : "",
      disputedWords = `${[...contested].map((id) => nameOf(id)).join(", ")} disputed`,
      fillName = (id) =>
        pagesOf(id).length && !allNamed ? `${nameOf(id)}, named by ${labelsOf(pagesOf(id))}` : nameOf(id);
    proposals.push({
      id: `${slate}|${team}|starter|${hashOf(JSON.stringify(idFive.sort()))}`,
      kind: "starter",
      team,
      player: ins[0],
      players: ins,
      bench: outs,
      text: allFill
        ? `${allNamed ? `${labelsOf(sources)}: ` : ""}START: ${incoming.map(fillName).join("; ")} (fills the open place; ${disputedWords})${benchWords}` // the page that names him is credited; a man no page names is the engine's, and none is
        : `${labelsOf(sources)}: START: ${ins.map((m) => m.name).join(", ")}${benchWords}`,
      detail: `${allFill && !allNamed ? "" : `${word[0].toUpperCase()}${word.slice(1)}; `}${fill.length && !allFill ? `${fill.map(fillName).join("; ")} fills the open place (${disputedWords}); ` : ""}TwoGun has ${ins.length > 1 ? "them at" : "him at"} ${tg} min${ins.length === 1 ? `; the console has him on ${roles[incoming[0]] === "bench_plus" ? "Bench+" : roles[incoming[0]]}` : ""}`,
      sources,
      twogun: { minutes: tgMin(byId.get(incoming[0])) ?? null },
      actions: [{ fn: "setStarters", team, starters: incoming, bench: missing }], // console-card.js autoApplyProposal: the five-starter move that puts these men in and those out
      signature: JSON.stringify({
        kind: "starter",
        in: incoming,
        out: missing,
        s: sources.map((s) => [s.key, s.lineup]),
      }),
    });
  }
  // A disputed man the console still starts, whom no offered proposal benches (a start for this five was already applied, a typed number holds him, or no chart order was usable): said, never silent (G62).
  const news = Object.fromEntries(Object.entries(view).map(([t, v]) => [t, v?.news ?? {}])),
    offered = autoPlan({ proposals }, news);
  const offeredIds = new Set([...offered.apply, ...offered.info].map((p) => p.id));
  for (const { team, ids, why, old, head, skip } of stuck) {
    if (skip) continue;
    for (const id of ids) {
      if (
        proposals.some(
          (p) => p.kind === "starter" && p.team === team && offeredIds.has(p.id) && p.bench.some((b) => b.id === id),
        )
      )
        continue;
      const name = nameOf(id, null);
      conflicts.push({
        id: `${slate}|${team}|conflict|${id}|starts`,
        kind: "conflict",
        team,
        text: old
          ? `${team}: ${name} is disputed between the pages; ${OLD_FIVE}.`
          : `${team}: the console still starts ${name}, whom the pages dispute; ${head ? "the engine has him at the head of the bench, but " : ""}no start is offered to move him (${why ?? "a start for this five may already have been applied"}).`,
        sides: [],
        signature: JSON.stringify({ kind: "contested-starts", id, why: why ?? null }),
      });
    }
  }
  // an Out kept from a stale source stays in force (Adam 11-13): only the others wait
  // the NBA's Confirmed list has no age limit: a proposal resting on it alone is never held by stale pages (Adam 9:05 AM 12-07, the lead's round 2)
  if (stale)
    for (const p of proposals.filter(
      (x) =>
        !(x.kind === "out" && x.sources.every((src) => src.kept)) &&
        !(x.sources.length && x.sources.every((src) => src.key === OFFICIAL_KEY)),
    ))
      p.noApply = `the lineup read is ${stale.ageMin == null ? "of unknown age" : `${stale.ageMin} minutes old`}, so nothing from it is made by itself until the next pull`;
  for (const p of proposals) p.auto = isAuto(p);
  return { proposals, conflicts, stale };
}
