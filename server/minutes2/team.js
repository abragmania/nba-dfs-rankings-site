// One team's figures from the separate minutes model (Adam's yes to question M-98, 4:36 PM 12-23), shared by the backtest (tools/minutes2_backtest.mjs) and the Player list's view-only
// New min column (board-figure.js, Adam 4:48 PM 12-23, question M-100): starters by the rule, the bench by the learned model, the position layer when asked, then the fit to 240.
import fs from "../../site/shim/fs.js?v=a4effc2c9e01";
import path from "../../site/shim/path.js?v=a4effc2c9e01";
import { manForm, starterMinutes, spotMinutes, teamContext, benchRow, spotsOf } from "./features.js?v=a4effc2c9e01";
import { fitGbm, predictGbm } from "./gbm.js?v=a4effc2c9e01";
import { needTilt, fitTeam } from "./predict.js?v=a4effc2c9e01";

export const MIN_TRAIN_ROWS = 200; // fewer bench rows than this before a night and no model is fitted for it

/** The bench model for `night`, fitted on the training rows of games before it; null with fewer than MIN_TRAIN_ROWS. */
export function modelFor(rows, night) {
  const train = rows.filter((r) => r.date < night);
  return train.length < MIN_TRAIN_ROWS
    ? null
    : {
        model: fitGbm(
          train.map((r) => r.x),
          train.map((r) => r.y),
        ),
        rows: train.length,
      };
}

/** The mean minutes of every starter in games before `night`: a starter's spot figure when his team has no games yet; null with none. */
export function leagueStarterMinutes(games, night) {
  const mins = games
    .filter((g) => g.date < night)
    .flatMap((g) => g.sides.flatMap((s) => s.entries.filter((e) => e.started).map((e) => e.min)));
  return mins.length ? mins.reduce((a, v) => a + v, 0) / mins.length : null;
}

/**
 * DraftKings' positions joined to box-score ids through each slate's boxscore.json (dk_id with bbr_id) and slate.json (dk_id with positions): Map bbr -> spots. Also lists the slates that have a
 * boxscore.json. A slate whose files cannot be read is named in `skipped`.
 */
export function slatePositions(slatesDir) {
  const spotByBbr = new Map(),
    withBox = [],
    skipped = [];
  for (const s of fs.existsSync(slatesDir) ? fs.readdirSync(slatesDir).sort() : []) {
    const dir = path.join(slatesDir, s),
      boxFile = path.join(dir, "boxscore.json"),
      slateFile = path.join(dir, "slate.json");
    if (!fs.existsSync(boxFile) || !fs.existsSync(slateFile)) continue;
    let box, slate;
    try {
      box = JSON.parse(fs.readFileSync(boxFile, "utf8"));
      slate = JSON.parse(fs.readFileSync(slateFile, "utf8"));
    } catch (e) {
      skipped.push(`${s}: ${e.message.slice(0, 80)}`);
      continue;
    }
    const posByDk = new Map((slate.players ?? []).map((p) => [String(p.dk_id), p.positions]));
    for (const p of box.players ?? [])
      if (p.bbr_id && posByDk.has(String(p.dk_id))) spotByBbr.set(p.bbr_id, spotsOf(posByDk.get(String(p.dk_id))));
    withBox.push({ s, dir, box, posByDk });
  }
  return { spotByBbr, withBox, skipped };
}

/**
 * One team's minutes. men: [{ key, bbr (or null), spots, starter, playing }] (the five and who is out as given); idx: features.js indexSeason; spotOf: bbr -> spots; fallback: the spot figure with no
 * team history; model: modelFor's model. Returns Map key -> minutes: the fitted figure for a man playing, 0 for a man out. Pure.
 */
export function teamFigures({ team, night, men, idx, spotOf, fallback, model, layer = false }) {
  const withForm = men.map((m) => ({ ...m, form: manForm(m.bbr ? idx.men.get(m.bbr) : undefined, night) }));
  const starters = withForm.filter((m) => m.playing && m.starter),
    bench = withForm.filter((m) => m.playing && !m.starter),
    outs = withForm.filter((m) => !m.playing);
  const sFig = starters.map((m) => ({
    key: m.key,
    minutes: starterMinutes(m.form.starts, spotMinutes(idx.teams.get(team), night, m.spots, spotOf, fallback)),
  }));
  const ctx = teamContext(
    sFig.map((x) => x.minutes),
    bench.map((m) => m.form),
    outs.map((m) => m.form),
  );
  const bFig = bench.map((m) => ({
    key: m.key,
    spots: m.spots,
    minutes: Math.max(0, predictGbm(model, benchRow(m.form, ctx))),
  }));
  const fit = fitTeam(
    sFig,
    layer
      ? needTilt(
          bFig,
          outs.map((m) => ({ minutes: m.form.avg10, spots: m.spots })),
        )
      : bFig,
  );
  const out = new Map();
  for (const x of [...fit.starters, ...fit.bench]) out.set(x.key, x.minutes);
  for (const m of outs) out.set(m.key, 0);
  return out;
}
