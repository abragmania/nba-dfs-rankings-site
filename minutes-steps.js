// Every step and every set number that can move a player's projected minutes, in the order the code runs, in words anyone can read. Each value is the constant the code itself uses, imported and never typed again, and
// tests/minutes_steps.test.mjs fails when the code on the path holds a number this list lacks.
// It reads nothing when run, but it imports constants from server/minutes, server/slate and server/overrides, which the browser is not served: a page shows it through a server answer, never by loading this file.
import { SPOT_MIN, OVERLAP, PLAYS_SPOT, STAND_FAR } from "./team-spots.js";
import { TEAM_MINUTES, GAME_MAX, BENCH_MAX, TOGETHER_MIN, TOGETHER_SAY, SHARE_STEP } from "./team-minutes.js";
import { BLOWOUT_MIN, ROLE_DECAY, CUT_USUAL, CUT_UNDER, CUT_OTHERS, FOULS, FOUL_UNDER, SHORT_START_SHARE, DRESSED_SHORT, DRESSED_LONG, DRESSED_SPIKE } from "./role-mean.js";
import { MIN_GAP, K_MAX, MOST, OWN_SAY, PAUSE_SHARE, RAMP_TABLE } from "./return-ramp.js";
import { REGULAR_MIN as REGULAR_BY_MINUTES, STEADY_GAMES, NEAR_SPOT, STARTER_SHARE, ROTATION_EXTRA, REAL_MIN, REGULAR_OUT as REGULAR_OUT_SIT } from "./rotation-tonight.js";
import { REGULAR_MIN as REGULAR_OUT, FEW_STARTS } from "./predictor-core.js";
import { FLOW_BENCH, FLOW_FIVE, FLOW_BESIDE, BENCH_LINE, RISE_MOST, RISE_FULL, BLOCKED, FORCED_FLOOR, NEED_MIN, TOSS_UP } from "./team-need.js";
import { GATE } from "./rotation-gate.js";
import { IDLE_GAMES, IDLE_MOST, TOKEN_MIN, IDLE_OUTS, BACK_MIN, BACK_GAMES } from "./idle-bench.js";
import { BENCH_PLUS_MEAN, BENCH_PLUS_MIN_GAMES, BENCH_PLUS_LAST, BENCH_PLUS_FADE } from "./bench-plus-rule.js";
import { LATE_TAG_MS, FAR_MS, MIN_GROUP, SIT_UNDER, COUNTED_AT, AWAY_GAMES, LONG_GAMES, NO_COUNTS, PULL } from "./q-odds.js";
import { FIVE } from "./minutes-rules.js";
import { STALE_MIN, PAGES_AGREE } from "./lineup-proposals.js";
import { PLAYS_THERE, SHARED_COLUMN } from "./depth-cols.js";
import { SIZE, CLOSE, ESPN_APART, THIN_MIN, PASSER, UNLISTED, BIG_INSIDE, BIG_GUARD, PLAYS, FAR_SPOTS } from "./five-fit.js";
import { MR_DEFAULT_CAP, MIN_CAP, MAX_CAP } from "./minutes-restriction.js";
import { PIN_MAX } from "./override-limits.js";
import { RECENCY_PRIOR, COACH_USED_MIN } from "../minutes/minutes-predictor.js";
import { GONE, LAST_START, MIN_GAMES } from "../minutes/usual-role.js";
import { STARTERS } from "../minutes/rotation-util.js";
import { OFF_BOARD_RULE } from "../minutes/off-board.js";
import { PASS_MIN } from "../minutes/depth-view.js";
import { LISTED_FIRST, SHARE_POINTS, SHARE_SEEN, SOURCE_VOTE, SOURCE_LISTING } from "../minutes/pos-consensus.js";
import { AFTER_TIP_GRACE_MS } from "../minutes/snapshot.js";
import { SHARE_MIN } from "../slate/pbp-positions.js";
import { TAG_LIFE_MS } from "../slate/q-facts.js";
import { BUILD } from "../slate/depth-build.js";
import { MIN_MAX } from "../slate/edits-shape.js";
import { RANGES } from "../overrides/store.js";
import { REGULATION_MINUTES, OT_PERIOD_MINUTES } from "../../tools/minutes_lookback_core.mjs";

const HOUR_MS = 3600e3;
const hours = (ms) => `${ms / HOUR_MS} hours`;
const pct = (share) => `${Number((share * 100).toFixed(2))}%`;

const step = (key, basis, title, what) => Object.freeze({ key, title, what, basis });

/** The steps, in the order the code runs: { key, title, what, basis ("his games" | "the team" | "your word" | "news") }. The keys a player's own line can carry are all here. */
export const STEPS = Object.freeze([
  step("out", "news", "Who is out", "A player is out when you mark them out, or when the injury report or a lineup page has them Out or Doubtful. They get 0 minutes and their minutes are open for the others."),
  step("odds", "news", "Questionable players", "A Questionable player is given a chance to play, counted from how often players tagged like that have played this season. The chance is shown on their tag only: every Questionable player is projected as playing. Your own call stands over it."),
  step("usual_five", "his games", "Who usually starts", "Each player is judged by how often they started the games they were healthy for, with recent games counting more. The five highest are the usual starters."),
  step("starters", "news", "Who starts tonight", "The NBA's official five starts. Without it, the lineup pages' five. Without that, your moves on the depth chart and then the usual starters who are playing. Your Starter and Bench marks change it last."),
  step("open_start", "the team", "Who starts for a missing starter", "When fewer than five are named, the known starters are placed where they fit best and the open spot is filled. In order: a player a lineup page starts, your depth chart, a center for a center, players in the rotation before the others, then whoever plays that spot, and of those the one who starts most. Who started the last time the missing starter sat is not looked at."),
  step("off_board", "his games", "Players not on tonight's list", "A player on the team but not on tonight's player list, whom no news has in or out, counts as playing only if they have been playing lately. If not, they are left out of the team tonight."),
  step("games", "his games", "Reading the past games", "Every game this season is read. A game that went to overtime is scaled down so the team's minutes add to a normal game."),
  step("normal_games", "his games", "Which games say what is normal", "Games just back from an injury, nights cut short and blowouts are left out of a player's average, as long as enough games are left."),
  step("normal", "his games", "A player's normal minutes", "The plain average of a player's own games in tonight's role, every game counting the same. A usual starter who starts gets the average of their starts. A bench player gets the average of their bench games here, or of all their games if there are none. A usual starter on the bench tonight gets the average of their bench games, or of their starts if there are none. A bench player with no games this season has a normal of 0. How high a player can go is the average of the games above that normal."),
  step("bench_plus", "his games", "Top bench players", "A bench player who plays a lot is called Bench+. They keep their usual minutes whoever starts ahead of them, and are first in line for open minutes. Your Bench or Bench+ mark decides over it."),
  step("rotation_size", "his games", "How many players this coach uses", "The coach's usual count of players who get ten minutes or more, with recent games counting more, sets how many are in tonight's rotation."),
  step("rotation_test", "his games", "Is a player in the rotation", "A player's last games are checked for real minutes. A game the coach sat them counts against them here. It never lowers their average. A player who played more of their last 5 games dressed than they sat, with 10 minutes or more on average when they played, passes all the same: a sit or two lowers their minutes, never their place."),
  step("idle", "his games", "Bench players who do not get in", "A healthy bench player who sat or only got a token run in most of the last games gets 0, if the team has enough players without them. If they got real minutes in their latest games they are back in, no matter who was out in those games. A player who played more of their last 5 games dressed than they sat, with 10 minutes or more when they played, is never held this way."),
  step("seat", "the team", "Tonight's rotation", "The starters are in. Then the bench players with the most minutes who pass the rotation check. Each rotation player who is out opens a place for the next one in line at his spot on the depth chart, then at the spot next to it. A player who passes the rotation check goes before one who fails it, wherever he plays; the spot orders players alike on that, and recent minutes only order players alike there. Someone brought in that way is only needed while the players ahead of them leave minutes open. If those players already fill the game, and the spot they play, they are out of tonight's rotation. Someone you marked or dragged up stays in. A player outside the rotation starts at 0. Your drags, marks and out of rotation calls decide over it."),
  step("sit_out", "the team", "Sat last game, regular out", "When a regular is out, a player from outside the rotation whom the coach sat healthy last game gets 0. As many of them may still play as there are real players who played last game and are out now, less those who came back. A player the team needs at a spot plays all the same. So does a player who played more of their last 5 games dressed than they sat, with 10 minutes or more when they played: a sit or two lowers their minutes, never their place."),
  step("spots", "his games", "Where each player plays", "It starts with the positions: 48 minutes at center, 48 at each of the others, and who plays there. A player's minutes sit at the spots they have really played this season. With no such record, the depth chart's position is used. The five starters are arranged so each stands as close as possible to where they play."),
  step("hold", "his games", "Back from an injury", "A player just back from missing games gets only part of their normal, and part of how high they can go. In the first game back the part comes from how many games they missed. From the second game on it is their own: halfway between what they played in their latest game back and their normal, leaving out blowouts and games they left hurt. Once they play their normal again it is over. Nobody is eased who has already played their normal again since coming back, or who is a bench player failing the rotation check."),
  step("limit", "news", "A minutes limit", "News of a minutes restriction, or your own cap, is the most a player can get. When there are both, the lower one counts."),
  step("own", "your word", "Your standing number for a player", "Your own usual minutes for a player replace their normal. They play exactly that, and the rest of the team is fitted around it."),
  step("fill_in", "the team", "Someone starting who usually does not", "They begin at their own normal and go up first, before the bench. They can go as high as this team's starters at that spot have averaged, or as high as the usual starters beside them average, whichever is lower. They can always reach their own high. With no games this season, that starters' figure is their normal too."),
  step("need", "the team", "Where an out player's minutes go", "The team's need comes first. An out player's minutes, less what a player starting in his place goes up by, go down the depth chart at each spot he plays: first the bench players whose main spot it is, then any who have played it, the most there first. Recent games only decide between two players at a real toss-up. The bench players in line share the biggest part, those whose main spot it is first, the starters who also play the spot a small part, and the part of the players at the spot next to it goes to them only after the bench players in line; the rest is spread over the team, as this season's games show it goes. Nobody takes all of it. A player out a long time still leaves his spot to be filled by the players who play it. How far a player goes up follows the minutes he already plays, and a little more when the out player stood right above him at his own spot. If the players already there cannot cover the spot, the next player in line is put in the rotation whatever his recent games, a healthy sit or the idle rule, and gets at least a real backup's minutes. A player out for a while frees less, since the bench's recent games already hold it. All of it comes out of what the team's own players leave open of the 240, the backup's minutes first, so nobody else is cut to pay for it."),
  step("too_many", "the team", "Too many minutes for one game", "Everybody's own average holds nights when a teammate was away, so a team's averages often add to more than 240, and someone starting for a player who is out going up adds more. When it is too much, the usual starters and the Bench+ players keep theirs. What the averages alone are over comes off the other bench players, the same share each. What someone went up by for starting is paid by that player, never under their own usual, and by the other bench players, the same share each, but a big never pays for a guard or a guard for a big. What those players cannot give, the one starting does not get. Bench+ players give only when that is not enough. If one spot is still too full, some first slide to a spot with room, one they play or the one next to it, never two over. What is still too many comes off the bench players there together, each by the minutes they have, so no one player carries it. Starters lose minutes last."),
  step("open", "the team", "Open minutes at a spot", "Only players who play that spot get its open minutes. The starters there go up to their high first, by how much room each has. Then the bench players there, one at a time, the first in the order first. If the spot is still open, someone starting there who usually does not goes on to a regular starter's minutes. Then players still under their high whose own spot is full get more: the others there who also play the open spot move over to it. Only then do the bench players at the open spot go past their high, never past the starter they share the spot with. Then come players this coach has not been using lately. Only when nobody who plays the spot can take more do players from the next spot over, and last anyone but a guard for a big's spot or a big for a guard's."),
  step("past_high", "the team", "Everyone at their high and minutes still open", "What is left goes first to the players who could stand at the open spot, in proportion to the minutes each already has, a starter as far as this team's starters go and a bench player never past a starter. Only what they cannot take is shared by everybody. A player on the way back from injury, one at a limit and one with your own number are asked last or not at all."),
  step("together", "his games", "Two players after the same minutes", "When someone starting who usually does not takes minutes from a bench player in the rotation, two things are weighed: the one starting tonight has the job, and how the two shared their minutes in this season's games both of them played for this team, blowouts left out and every game counting the same. If the bench player had 68% of their minutes together, they get half of that, 34% of the lost minutes, back and the other player gives them up. This is only for two players who can fill the same position: a spot each of them plays 10% of the time or more. Only the lost minutes are split. The one starting never drops under their own normal, and nobody else moves."),
  step("no_boxes", "his games", "A team with no past games to read", "Each player takes the usual minutes saved on the depth chart, and the team is fitted to a full game the same way."),
  step("typed", "your word", "Minutes you type", "The number you type is that player's minutes. Nobody else moves for it, so the team can add to more or less than a full game."),
  step("tip", "the team", "Once the game starts", "The minutes saved at the tip are kept. Later news does not change them, but your own later change does."),
]);

const num = (step, where, value, kind, effect, words, shown = null) => Object.freeze({ step, value, words, kind, effect, where, ...(shown ? { shown } : {}) });
const board = (name) => `server/board/${name}`;

/** One row of the return table: from so many games missed on, his share of normal in each game back. */
const rampRow = (r, i) => [
  num("hold", board(`return-ramp.js:RAMP_TABLE[${i}].from`), r.from, "flat", "minutes", `This row is for a player who missed ${r.from} games or more in a row${i ? ` and fewer than ${RAMP_TABLE[i - 1].from}` : ""}.`),
  ...r.back.map((v, k) => num("hold", board(`return-ramp.js:RAMP_TABLE[${i}].back[${k}]`), v, "flat", "minutes", `After ${r.from} or more missed, game ${k + 1} back is ${pct(v)} of normal${k ? ", used only when none of his games back can be read" : ""}. A 30 minute player gets ${(30 * v).toFixed(1)}. Quicker than past returns measured, on your word.`)),
];

/** Every set number, in the order of the steps: { step, value, words, kind, effect, where ("file:constant"), shown (a time in plain units, only where the value is in milliseconds) }. kind: "flat" (a number someone picked),
 *  "game" (a fact of basketball), "fit" (measured or chosen on real games). effect: "minutes" (moves minutes), "counts" (decides which games count, or how much), "rotation" (decides who plays or starts). */
export const NUMBERS = Object.freeze([
  num("odds", board("q-odds.js:SIT_UNDER"), SIT_UNDER, "flat", "rotation", `Every Questionable player is projected as playing, whatever his chance to play. The chance is only shown; ${SIT_UNDER}% is the line under which it reads "just under ${SIT_UNDER}%" or lower.`),
  num("odds", board("q-odds.js:FAR_MS"), FAR_MS, "flat", "rotation", `From ${hours(FAR_MS)} before the tip the chance shown switches to the near counts. Before that it comes from the far counts.`, hours(FAR_MS)),
  num("odds", board("q-odds.js:COUNTED_AT.far"), COUNTED_AT.far, "flat", "rotation", `Earlier than that, the chance comes from players still tagged Questionable ${COUNTED_AT.far} hours before their games. It is shown and sits nobody.`),
  num("odds", board("q-odds.js:COUNTED_AT.near"), COUNTED_AT.near, "flat", "rotation", `From then on, the chance comes from players still tagged Questionable ${COUNTED_AT.near} hours before their games. It is shown and sits nobody.`),
  num("odds", board("q-odds.js:LATE_TAG_MS"), LATE_TAG_MS, "flat", "rotation", `A tag put on less than ${hours(LATE_TAG_MS)} before the tip is a late one. Late tags are counted as their own group, and they play less often.`, hours(LATE_TAG_MS)),
  num("odds", "server/slate/q-facts.js:TAG_LIFE_MS", TAG_LIFE_MS, "flat", "rotation", `A tag older than ${hours(TAG_LIFE_MS)} before the tip belongs to an earlier game and is not read for tonight.`, hours(TAG_LIFE_MS)),
  num("odds", board("q-odds.js:AWAY_GAMES"), AWAY_GAMES, "flat", "rotation", `A Questionable player who missed the last ${AWAY_GAMES} games or more is compared with others who were away, not with players who just played.`),
  num("odds", board("q-odds.js:LONG_GAMES"), LONG_GAMES, "flat", "rotation", `A Questionable player who missed ${LONG_GAMES} games or more is compared with others who were away that long.`),
  num("odds", board("q-odds.js:MIN_GROUP"), MIN_GROUP, "flat", "rotation", `With fewer than ${MIN_GROUP} similar players counted this season, no chance is given and the player is projected as playing.`),
  num("odds", board("q-odds.js:PULL"), PULL, "flat", "rotation", `A small group is not taken at its word. The larger group it belongs to counts as if it were ${PULL} more players, so 2 of 5 does not simply read as 40%.`),
  num("odds", board("q-odds.js:NO_COUNTS"), NO_COUNTS, "flat", "rotation", `If nobody at all has been counted yet, the starting guess is ${pct(NO_COUNTS)}.`),

  num("usual_five", "server/minutes/rotation-util.js:STARTERS", STARTERS, "game", "rotation", `${STARTERS} players start, so a team has at most ${STARTERS} usual starters.`),
  num("usual_five", board("role-mean.js:ROLE_DECAY"), ROLE_DECAY, "flat", "counts", `To say who usually starts, each game back counts ${pct(ROLE_DECAY)} as much as the one after it. Someone who started the last five games beats someone who started five in November. This is not used for average minutes.`),
  num("usual_five", "server/minutes/usual-role.js:MIN_GAMES", MIN_GAMES, "flat", "counts", `A player needs ${MIN_GAMES} games with this team to be judged on them. A player traded here yesterday is judged by games for every team this season.`),
  num("usual_five", "server/minutes/usual-role.js:GONE", GONE, "flat", "rotation", `An injured starter stays a usual starter through ${GONE} missed team games in a row. After that the place is given up until they play again.`),
  num("usual_five", "server/minutes/usual-role.js:LAST_START", LAST_START, "fit", "rotation", `When a usual starter is out, a bench player who started the last game gets ${LAST_START} added to a score that runs from 0 to 1. That puts them ahead for the open start.`),

  num("starters", board("minutes-rules.js:FIVE"), FIVE, "game", "rotation", `Exactly ${FIVE} start. If more are named, the first ${FIVE} in tonight's order do. If fewer are, the rest are filled in.`),
  num("starters", board("lineup-proposals.js:PAGES_AGREE"), PAGES_AGREE, "flat", "rotation", `${PAGES_AGREE} lineup pages must agree before an unconfirmed starter counts. One page is enough when it is the only one that says confirmed. When pages have confirmed different fives, one that ${PAGES_AGREE} of them share wins.`),
  num("starters", board("lineup-proposals.js:STALE_MIN"), STALE_MIN, "flat", "rotation", `A lineup page last read more than ${STALE_MIN} minutes ago has no say in who starts. The NBA's own official five never gets too old.`),

  num("open_start", board("depth-cols.js:PLAYS_THERE"), PLAYS_THERE, "fit", "rotation", `A player counts as playing a spot when ${pct(PLAYS_THERE)} or more of their time is there. Only then are they right for a start at it.`),
  num("open_start", board("depth-cols.js:SHARED_COLUMN"), SHARED_COLUMN, "flat", "rotation", `If the chart has nobody at a spot tonight and ${SHARED_COLUMN} of the lineup pages' starters are at one other spot, one of those is moved over first.`),
  num("open_start", board("five-fit.js:SIZE"), SIZE, "fit", "rotation", `When the starters are placed, size counts too. Each step from a player's natural place, guard to center, costs ${SIZE}, and two steps cost four times that. A spot never played costs 1.`),
  num("open_start", board("five-fit.js:CLOSE"), CLOSE, "flat", "rotation", `Two ways to place the starters within ${CLOSE} of each other are called equally good, and ESPN's depth chart may decide.`),
  num("open_start", board("five-fit.js:ESPN_APART"), ESPN_APART, "flat", "rotation", `ESPN's depth chart decides between them only when its places differ by ${ESPN_APART} or more in all.`),
  num("open_start", board("five-fit.js:THIN_MIN"), THIN_MIN, "flat", "rotation", `How far the record of where a player has played is trusted against ESPN's depth chart. At ${THIN_MIN} minutes this season it counts half as much as ESPN. At ${THIN_MIN * 3} it counts three quarters as much, and it never counts more than ESPN.`),
  num("open_start", board("five-fit.js:PASSER"), PASSER, "flat", "rotation", `When two players could both be the point guard, the one with ${PASSER} times the assists a minute is.`),
  num("open_start", "server/minutes/depth-view.js:PASS_MIN", PASS_MIN, "flat", "counts", `Assists are only compared for a player with ${PASS_MIN} minutes or more this season.`),
  num("open_start", board("five-fit.js:UNLISTED"), UNLISTED, "flat", "rotation", `A player ESPN does not list at a spot counts as ${UNLISTED}th there, which means behind everyone.`),
  num("open_start", board("five-fit.js:BIG_INSIDE"), BIG_INSIDE, "flat", "rotation", `A big is someone who plays ${pct(BIG_INSIDE)} or more of their time at power forward and center. A big is not put at guard while a smaller starter is up front.`),
  num("open_start", board("five-fit.js:BIG_GUARD"), BIG_GUARD, "flat", "rotation", `A big also plays less than ${pct(BIG_GUARD)} of their time at the guard spots.`),
  num("open_start", board("five-fit.js:PLAYS"), PLAYS, "flat", "rotation", `When the starters are placed, ${pct(PLAYS)} of a player's time at a spot is enough to say they play there.`),
  num("open_start", board("five-fit.js:FAR_SPOTS"), FAR_SPOTS, "flat", "rotation", `A starter is not placed ${FAR_SPOTS} or more spots from every spot they play when another way avoids it. A point guard is not put at power forward.`),
  num("open_start", "server/slate/pbp-positions.js:SHARE_MIN", SHARE_MIN, "flat", "rotation", `A spot is listed for a player when it holds ${pct(SHARE_MIN)} or more of their time. Listed spots say who can move over to a spot with nobody tonight.`),
  num("open_start", "server/minutes/pos-consensus.js:LISTED_FIRST", LISTED_FIRST, "flat", "rotation", `To fill a spot with nobody tonight, any spot a player has played is worth ${LISTED_FIRST} points, so a player who has played it always comes before one only the sites put there.`),
  num("open_start", "server/minutes/pos-consensus.js:SHARE_POINTS", SHARE_POINTS, "flat", "rotation", `On top of that, each 1% of the player's time at the spot is worth ${SHARE_POINTS / 100} points, so the player with the most time there is taken first and a 5% player only after those above him.`),
  num("open_start", "server/minutes/pos-consensus.js:SHARE_SEEN", SHARE_SEEN, "flat", "rotation", `A spot under ${pct(SHARE_SEEN)} of a player's time is a few garbage minutes and does not count as one they have played.`),
  num("open_start", "server/minutes/pos-consensus.js:SOURCE_VOTE", SOURCE_VOTE, "flat", "rotation", `For the same choice, a site that names it as the player's main spot is worth ${SOURCE_VOTE} points.`),
  num("open_start", "server/minutes/pos-consensus.js:SOURCE_LISTING", SOURCE_LISTING, "flat", "rotation", `For the same choice, a site that only lists the player there as a second spot is worth ${SOURCE_LISTING} point.`),

  num("off_board", "server/minutes/off-board.js:OFF_BOARD_RULE.last", OFF_BOARD_RULE.last, "flat", "counts", `For a player who is not on tonight's list, the team's last ${OFF_BOARD_RULE.last} games are looked at.`),
  num("off_board", "server/minutes/off-board.js:OFF_BOARD_RULE.min", OFF_BOARD_RULE.min, "flat", "rotation", `They must have played in ${OFF_BOARD_RULE.min} of those to count as playing tonight. Miss one, and they are left out.`),

  num("games", "tools/minutes_lookback_core.mjs:REGULATION_MINUTES", REGULATION_MINUTES, "game", "counts", `A normal game is ${REGULATION_MINUTES} minutes. Overtime games are scaled back to it before a bench player's minutes are read for Bench+.`),
  num("games", "tools/minutes_lookback_core.mjs:OT_PERIOD_MINUTES", OT_PERIOD_MINUTES, "game", "counts", `Each overtime is ${OT_PERIOD_MINUTES} minutes. In a one overtime game 40 minutes count as ${((40 * REGULATION_MINUTES) / (REGULATION_MINUTES + OT_PERIOD_MINUTES)).toFixed(1)}.`),

  num("normal_games", board("role-mean.js:CUT_OTHERS"), CUT_OTHERS, "flat", "counts", `Games are left out of an average only while ${CUT_OTHERS} or more stay. A starter with four starts, two of them blowouts, keeps all four.`),
  num("normal_games", board("role-mean.js:BLOWOUT_MIN"), BLOWOUT_MIN, "flat", "counts", `A game won or lost by ${BLOWOUT_MIN} points or more is a blowout and is left out of the average.`),
  num("normal_games", board("role-mean.js:CUT_USUAL"), CUT_USUAL, "flat", "counts", `Only a player who usually plays ${CUT_USUAL} minutes or more can have a night cut short. For anyone under that, a short night is ordinary and counts.`),
  num("normal_games", board("role-mean.js:DRESSED_SHORT"), DRESSED_SHORT, "fit", "minutes", `A bench player's usual is the average of their last ${DRESSED_SHORT} games dressed for the team. A game the coach sat them counts 0 while no game they played has come since; once they play again, those sits are not counted. A game they were inactive or out, a night they left hurt, and the games they were eased back after an injury are not counted; a blowout counts.`),
  num("normal_games", board("role-mean.js:DRESSED_SPIKE"), DRESSED_SPIKE, "flat", "minutes", `When a bench player's last ${DRESSED_SHORT} games dressed run ${DRESSED_SPIKE} minutes or more over their season figure, a short spike that partly fades, their usual is the average of that and their last ${DRESSED_LONG} games dressed.`),
  num("normal_games", board("role-mean.js:DRESSED_LONG"), DRESSED_LONG, "flat", "minutes", `The longer run a bench player's spike is averaged with: their last ${DRESSED_LONG} games dressed for the team.`),
  num("normal_games", board("role-mean.js:CUT_UNDER"), CUT_UNDER, "flat", "counts", `A game ${CUT_UNDER} or more minutes under usual is left out if it was a blowout, or the player got hurt, or missed the next game. A 32 minute player who left at 18 with an ankle is an example.`),
  num("normal_games", board("role-mean.js:FOUL_UNDER"), FOUL_UNDER, "flat", "counts", `A start ${FOUL_UNDER} or more minutes under usual is left out if the player was in foul trouble, or played less than ${pct(SHORT_START_SHARE)} of their usual.`),
  num("normal_games", board("role-mean.js:SHORT_START_SHARE"), SHORT_START_SHARE, "flat", "counts", `A start under ${pct(SHORT_START_SHARE)} of usual is left out whatever the reason. A 28 minute starter who played ${28 * SHORT_START_SHARE - 1} one night has that game left out.`),
  num("normal_games", board("role-mean.js:FOULS"), FOULS, "flat", "counts", `Foul trouble means ${FOULS} fouls or more. A starter with ${FOULS} fouls and 21 minutes who usually plays 32 has that game left out.`),

  num("bench_plus", board("bench-plus-rule.js:BENCH_PLUS_MEAN"), BENCH_PLUS_MEAN, "flat", "minutes", `A bench player who averages ${BENCH_PLUS_MEAN} minutes or more off the bench is Bench+: they keep their usual minutes while the other bench players and a stand-in starter still have some to give.`),
  num("bench_plus", board("bench-plus-rule.js:BENCH_PLUS_MIN_GAMES"), BENCH_PLUS_MIN_GAMES, "flat", "minutes", `It takes ${BENCH_PLUS_MIN_GAMES} games off the bench this season to be Bench+.`),
  num("bench_plus", board("bench-plus-rule.js:BENCH_PLUS_LAST"), BENCH_PLUS_LAST, "flat", "counts", `Only the last ${BENCH_PLUS_LAST} games off the bench are read for Bench+.`),
  num("bench_plus", board("bench-plus-rule.js:BENCH_PLUS_FADE"), BENCH_PLUS_FADE, "flat", "counts", `For Bench+ each game back counts ${pct(BENCH_PLUS_FADE)} as much as the one after it. This is not used for average minutes.`),

  num("rotation_size", "server/minutes/minutes-predictor.js:RECENCY_PRIOR.hl", RECENCY_PRIOR.hl, "fit", "counts", `To count how many players the coach uses, how often each one gets in and who is a regular, a game ${RECENCY_PRIOR.hl} days older counts half as much. This is not used for average minutes.`),
  num("rotation_size", "server/minutes/minutes-predictor.js:COACH_USED_MIN", COACH_USED_MIN, "flat", "rotation", `A player with ${COACH_USED_MIN} minutes or more in a game counts as one the coach used that night.`),
  num("rotation_size", board("rotation-tonight.js:ROTATION_EXTRA"), ROTATION_EXTRA, "flat", "rotation", `Tonight's rotation is the coach's usual count and ${ROTATION_EXTRA} more. A coach who uses 9 gets ${9 + ROTATION_EXTRA}.`),

  num("rotation_test", board("rotation-gate.js:GATE.last"), GATE.last, "flat", "counts", `The last ${GATE.last} games a player was healthy for are checked.`),
  num("rotation_test", board("rotation-gate.js:GATE.min_games"), GATE.min_games, "flat", "rotation", `With fewer than ${GATE.min_games} such games a player is not judged and stays in the running.`),
  num("rotation_test", board("rotation-gate.js:GATE.rot_min"), GATE.rot_min, "flat", "rotation", `${GATE.rot_min} minutes or more is a real night.`),
  num("rotation_test", board("rotation-gate.js:GATE.rot_share"), GATE.rot_share, "flat", "rotation", `A player needs a real night in ${pct(GATE.rot_share)} or more of those games. 4 of 10 fails and 5 of 10 passes.`),
  num("rotation_test", board("rotation-gate.js:GATE.rot_mean"), GATE.rot_mean, "fit", "rotation", `A player also needs to average ${GATE.rot_mean} minutes or more over those games, with a game the coach sat them counting as 0.`),
  num("rotation_test", board("rotation-gate.js:GATE.decay"), GATE.decay, "flat", "counts", `In that check each game back counts ${pct(GATE.decay)} as much as the one after it. This is not used for average minutes.`),

  num("idle", board("idle-bench.js:IDLE_GAMES"), IDLE_GAMES, "flat", "counts", `A bench player's last ${IDLE_GAMES} games here are looked at. Someone with fewer games here is new, and this step leaves them alone.`),
  num("idle", board("idle-bench.js:IDLE_MOST"), IDLE_MOST, "flat", "rotation", `If they sat healthy or had a token night in ${IDLE_MOST} or more of those, they get 0 tonight.`),
  num("idle", board("idle-bench.js:TOKEN_MIN"), TOKEN_MIN, "flat", "rotation", `Under ${TOKEN_MIN} minutes is a token night, like the last 3 minutes of a decided game.`),
  num("idle", board("idle-bench.js:IDLE_OUTS"), IDLE_OUTS, "flat", "rotation", `This is only done with ${IDLE_OUTS} regular out or none. With more out the coach needs the end of the bench, so nobody is held at 0.`),
  num("idle", board("idle-bench.js:BACK_MIN"), BACK_MIN, "flat", "rotation", `${BACK_MIN} minutes or more in each of their latest games puts a player back in.`),
  num("idle", board("idle-bench.js:BACK_GAMES"), BACK_GAMES, "flat", "rotation", `That takes their last ${BACK_GAMES} games in a row.`),
  num("idle", board("rotation-tonight.js:REGULAR_MIN"), REGULAR_BY_MINUTES, "flat", "rotation", `For this step, a regular is a usual starter or anyone who averages ${REGULAR_BY_MINUTES} minutes or more here.`),

  num("seat", board("rotation-tonight.js:NEAR_SPOT"), NEAR_SPOT, "flat", "rotation", `A player can take an out player's place when their spots match by ${NEAR_SPOT} or more. The same spot is ${OVERLAP.same} and the next spot over is ${OVERLAP.next}, so a small forward can come in for a power forward.`),
  num("seat", board("rotation-tonight.js:STARTER_SHARE"), STARTER_SHARE, "flat", "minutes", `A player who started more than ${pct(STARTER_SHARE)} of their games but is on the bench tonight keeps their usual minutes like a Bench+ player.`),
  num("seat", board("rotation-tonight.js:STEADY_GAMES"), STEADY_GAMES, "flat", "minutes", `A bench player with a real night in every one of their last games, at least ${STEADY_GAMES} of them, is also ahead of ordinary bench players for open minutes.`),

  num("sit_out", board("predictor-core.js:REGULAR_MIN"), REGULAR_OUT, "flat", "rotation", `This step only runs when someone who usually plays ${REGULAR_OUT} minutes or more is out.`),
  num("sit_out", board("rotation-tonight.js:REGULAR_OUT"), REGULAR_OUT_SIT, "flat", "rotation", `With one out who usually plays ${REGULAR_OUT_SIT} minutes or more, a player the coach sat healthy in the last game stays out of tonight's rotation.`),
  num("sit_out", board("rotation-tonight.js:REAL_MIN"), REAL_MIN, "flat", "rotation", `A real player here is one who usually plays ${REAL_MIN} minutes or more. Each one who played last game and is out now lets one more player off the end of the bench.`),

  num("spots", board("team-spots.js:SPOT_MIN"), SPOT_MIN, "game", "minutes", `There are ${SPOT_MIN} minutes at each spot, a full game. Two centers who average 30 and 25 cannot both keep them there.`),
  num("spots", board("team-minutes.js:TEAM_MINUTES"), TEAM_MINUTES, "game", "minutes", `The team's minutes add to ${TEAM_MINUTES}, which is ${SPOT_MIN} minutes at each of the ${FIVE} spots.`),
  num("spots", board("team-minutes.js:GAME_MAX"), GAME_MAX, "game", "minutes", `Nobody gets more than ${GAME_MAX} minutes, a full game.`),
  num("past_high", board("team-minutes.js:BENCH_MAX"), BENCH_MAX, "flat", "minutes", `A bench player stops at ${BENCH_MAX} minutes and the rest goes to the others. Only when nobody else can take it does the bench go past that.`),
  num("spots", board("team-spots.js:PLAYS_SPOT"), PLAYS_SPOT, "flat", "minutes", `A player plays a spot when ${pct(PLAYS_SPOT)} or more of their minutes this season were there. A guard with a few minutes at power forward gets none of the big men's minutes.`),
  num("spots", board("team-spots.js:OVERLAP.same"), OVERLAP.same, "flat", "minutes", `To arrange the five starters, a spot a player has played counts ${OVERLAP.same}, in full. Where they stand decides whose open minutes they can take.`),
  num("spots", board("team-spots.js:OVERLAP.next"), OVERLAP.next, "flat", "minutes", `The next spot over counts ${OVERLAP.next}, so a small forward is a half fit at power forward. A player with no known spot is a half fit everywhere.`),
  num("spots", board("team-spots.js:STAND_FAR"), STAND_FAR, "flat", "minutes", `When nobody closer can play a short spot, a player may stand up to ${STAND_FAR} spots from the one they mostly play: the team plays small or big, and a guard never plays center.`),
  num("spots", board("team-minutes.js:SHARE_STEP"), SHARE_STEP, "flat", "minutes", `Open minutes are handed out ${SHARE_STEP} of a minute at a time, so the order the players are listed in does not change who gets them.`),
  num("spots", board("team-spots.js:OVERLAP.far"), OVERLAP.far, "flat", "minutes", `A spot further away counts ${OVERLAP.far}, so a point guard is almost no fit at center.`),

  num("hold", board("return-ramp.js:MIN_GAP"), MIN_GAP, "flat", "minutes", `A player is eased back only after missing ${MIN_GAP} games or more in a row. After ${MIN_GAP - 1} missed they get their normal at once. The same count says which past games were played on the way back.`),
  num("hold", board("return-ramp.js:MOST"), MOST, "flat", "minutes", `Those missed games must be an injury's. If the coach simply sat the player for more than ${pct(MOST)} of them, there is no easing back.`),
  num("hold", board("return-ramp.js:K_MAX"), K_MAX, "flat", "minutes", `After ${K_MAX} games back the easing stops, whatever is left of it.`),
  num("hold", board("return-ramp.js:PAUSE_SHARE"), PAUSE_SHARE, "flat", "minutes", `A player still being eased back who misses games again, no more than ${pct(PAUSE_SHARE)} as many as the absence he is coming back from, is on a pause: he keeps climbing from what he last played. A longer absence starts a new return.`),
  num("hold", board("return-ramp.js:OWN_SAY"), OWN_SAY, "flat", "minutes", `From the second game back, normal counts ${pct(OWN_SAY)} and what they played in their latest game back the rest.`),
  ...RAMP_TABLE.flatMap(rampRow),

  num("limit", board("minutes-restriction.js:MR_DEFAULT_CAP"), MR_DEFAULT_CAP, "flat", "minutes", `When the news says a minutes restriction and gives no number, the most a player can get is ${MR_DEFAULT_CAP}. A number in the news is used instead.`),
  num("limit", board("minutes-restriction.js:MIN_CAP"), MIN_CAP, "flat", "minutes", `A number under ${MIN_CAP} in a restriction note is not taken as a limit.`),
  num("limit", board("minutes-restriction.js:MAX_CAP"), MAX_CAP, "game", "minutes", `A number over ${MAX_CAP} in a restriction note is not taken as a limit, as a game is ${MAX_CAP} minutes.`),
  num("limit", "server/overrides/store.js:RANGES.cap[1]", RANGES.cap[1], "game", "minutes", `The highest cap you can set on a player is ${RANGES.cap[1]} minutes.`),
  num("own", "server/overrides/store.js:RANGES.usual[1]", RANGES.usual[1], "game", "minutes", `The highest standing usual you can set for a player is ${RANGES.usual[1]} minutes.`),

  num("fill_in", board("predictor-core.js:FEW_STARTS"), FEW_STARTS, "flat", "minutes", `Someone with ${FEW_STARTS} starts or fewer this season who otherwise comes off the bench is treated as a stand-in, even when they look like a usual starter. Those few starts never set their minutes.`),
  num("need", board("team-need.js:FLOW_BENCH"), FLOW_BENCH, "flat", "minutes", `The bench players in line at the out player's spot share ${pct(FLOW_BENCH)} of his minutes there, as this season's games with one regular out show: the players whose main spot it is first, each as far as he can go up, then those who have only played it.`),
  num("need", board("team-need.js:FLOW_FIVE"), FLOW_FIVE, "flat", "minutes", `The usual starters who also play that spot share ${pct(FLOW_FIVE)} of them.`),
  num("need", board("team-need.js:FLOW_BESIDE"), FLOW_BESIDE, "flat", "minutes", `Another ${pct(FLOW_BESIDE)}, what this season's games gave the players whose main spot is next to it, goes first to the bench players in line who can still go up, and only then to those players. The rest is spread over the whole team when it is fitted to 240.`),
  num("need", board("team-need.js:BENCH_LINE"), BENCH_LINE, "flat", "rotation", `The first ${BENCH_LINE} rotation players in line at the spot share the bench part. In this season's games the first three gained about alike.`),
  num("need", board("team-need.js:RISE_MOST"), RISE_MOST, "flat", "minutes", `A player who already plays ${RISE_FULL} minutes or more goes up by ${RISE_MOST} at most this way.`),
  num("need", board("team-need.js:RISE_FULL"), RISE_FULL, "flat", "minutes", `A player who plays less than ${RISE_FULL} minutes goes up less, in proportion to the minutes he plays.`),
  num("need", board("team-need.js:BLOCKED"), BLOCKED, "flat", "minutes", `A player whose main spot is the out player's weighs ${BLOCKED} times as much and can go that much further: his minutes were held down by the player above him.`),
  num("need", board("team-need.js:FORCED_FLOOR"), FORCED_FLOOR, "flat", "minutes", `A player the team needs at a spot gets at least ${FORCED_FLOOR} minutes, what deep players first in line at a spot played on average this season.`),
  num("need", board("team-need.js:NEED_MIN"), NEED_MIN, "flat", "rotation", `A spot ${NEED_MIN} or more minutes short after the players already there and how far they can go up puts the next player in line in the rotation.`),
  num("need", board("team-need.js:TOSS_UP"), TOSS_UP, "flat", "rotation", `Two players whose shares of their time at the spot are within the same ${pct(TOSS_UP)} step are a toss-up, and recent games decide between them.`),
  num("together", board("team-minutes.js:TOGETHER_MIN"), TOGETHER_MIN, "flat", "minutes", `Two players must both have played in ${TOGETHER_MIN} games or more that were not blowouts. With fewer, the minutes are not split and stay with the one starting.`),
  num("together", board("team-minutes.js:TOGETHER_SAY"), TOGETHER_SAY, "flat", "minutes", `Their record together has ${TOGETHER_SAY * 100}% of the say. The other half is who starts tonight.`),

  num("no_boxes", "server/slate/depth-build.js:BUILD.exit_gap", BUILD.exit_gap, "flat", "counts", `In the usual minutes saved on the depth chart, a game followed by ${BUILD.exit_gap} or more missed games is left out, as an injury cut it short. That usual also counts recent games more, over the last ${BUILD.last} games played.`),

  num("typed", "server/slate/edits-shape.js:MIN_MAX", MIN_MAX, "game", "minutes", `The highest number you can type for a player's minutes is ${MIN_MAX}.`),
  num("typed", board("override-limits.js:PIN_MAX.m"), PIN_MAX.m, "game", "minutes", `The same on the Console and on a player's card: ${PIN_MAX.m} at most.`),
  num("typed", "server/overrides/store.js:RANGES.minutes[1]", RANGES.minutes[1], "game", "minutes", `The highest standing minutes number you can set for a player is ${RANGES.minutes[1]}.`),

  num("tip", "server/minutes/snapshot.js:AFTER_TIP_GRACE_MS", AFTER_TIP_GRACE_MS, "flat", "minutes", `If nothing was saved at the tip, a team's minutes are still worked out within ${hours(AFTER_TIP_GRACE_MS)} of it. After that they are shown as missing.`, hours(AFTER_TIP_GRACE_MS)),
]);
