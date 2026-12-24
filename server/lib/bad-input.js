// The one error for outside input that cannot be used (the rules repo's order on Adam's word, 9:33 PM 12-02; global G62): a file that cannot be read, text that is not JSON, a missing column, a
// wrong shape. A reader raises it, naming its source; a catch around a read takes only it (badInputOnly) and names the file where Adam looks, as before. Any other error is a fault in our own code:
// it is thrown again, so it stops the step and is never shown as missing data. The per-store errors (MinutesError, DepthError, OverrideError and the others) extend it: each is a named refusal of
// ours, never a code fault. Its name stays "Error", so a message shown as text reads as it did before. No import: pure modules (team-games.js, rotation/ledger.js) load it too.

export class BadInputError extends Error {
  /** message: the words shown, unchanged; source: the file or feed it is about (optional); code: a store's code; cause: the error it wraps. */
  constructor(message, { source = null, code, cause } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    if (source !== null) this.source = source;
    if (code !== undefined) this.code = code;
  }
}

/**
 * A file-system error (ENOENT, EPERM, EBUSY ...): the computer's fault, never our code's. Known by its errno code (E and capitals: lib/atomic.js keeps it on a rename it gave up on), never a store's
 * code (MINUTES_UNREADABLE) or Node's own code for a bad call (ERR_INVALID_ARG_TYPE, which is a fault in our code).
 */
export const isSystemError = (e) => e instanceof Error && typeof e.code === "string" && /^E[A-Z0-9]+$/.test(e.code);

/** The catch's rule: returns e when it is bad input, else throws it again (a code fault stops the step). */
export function badInputOnly(e) {
  if (e instanceof BadInputError) return e;
  throw e;
}

/** As badInputOnly, also taking a file-system error: for a step that writes, where a locked or full disk must fail only that file and never the pass. */
export function outsideOnly(e) {
  if (e instanceof BadInputError || isSystemError(e)) return e;
  throw e;
}

// The other catches around outside input (the lead's ruling of 12-03 on the rest of the order): where the readers below still refuse with a plain Error, the catch throws again only a
// code fault by its class, so a named refusal keeps working and a bug never reads as missing data.
const PARSE_WORDS =
  /JSON|Unexpected (token|end|non-whitespace|number|string)|Expected|Bad (control|escaped)|Unterminated|Invalid regular expression|in JSON at position/i;
const CALL_CODES =
  /^ERR_(INVALID_ARG_|MISSING_ARGS|OUT_OF_RANGE|INVALID_RETURN|INVALID_THIS|MODULE_NOT_FOUND|UNSUPPORTED_DIR_IMPORT|IMPORT_|REQUIRE_)/;

/**
 * A fault in our own code by its class: a TypeError, ReferenceError, RangeError or EvalError, a SyntaxError that is not a parse of input (JSON, a pattern), or Node's code for a bad call
 * (ERR_INVALID_ARG_TYPE and its kin). Never bad input or a file-system error, and never fetch's network failure ("fetch failed", a TypeError carrying the network's cause). Pure.
 */
export function isCodeFault(e) {
  if (!(e instanceof Error) || e instanceof BadInputError || isSystemError(e)) return false;
  if (typeof e.code === "string" && e.code.startsWith("ERR_")) return CALL_CODES.test(e.code);
  if (e instanceof SyntaxError) return !PARSE_WORDS.test(e.message);
  if (e instanceof TypeError && e.message === "fetch failed") return false;
  return e instanceof TypeError || e instanceof ReferenceError || e instanceof RangeError || e instanceof EvalError;
}

/** The catch's rule for those spots: returns e, or throws it again when it is a code fault, so the step stops. */
export function throwIfCodeFault(e) {
  if (isCodeFault(e)) throw e;
  return e;
}

/**
 * The rule for a watcher's or a per-cycle job's step, which must fail alone and never stop the loop: null when e is not a code fault (the caller words it as before); else the fault is logged
 * through `log` (the app's error logger, or a tool's) with its stack, and the words the step's failure carries are returned: a fault, never missing data.
 */
export function faultNote(e, step, log) {
  if (!isCodeFault(e)) return null;
  const message = String(e?.message ?? e);
  log(`a fault in the app's code (${step})`, { message, stack: String(e?.stack ?? "") });
  return `a fault in the app's code, not missing data (${message.slice(0, 160)}); its stack is in the log`;
}

/** faultNote's logger for a tool or watcher that writes its log to its own output: the line with the stack, on stderr. The one copy. */
export const logToConsole = (message, extra) => console.error(`${message}: ${extra?.stack || extra?.message || ""}`);

/**
 * Runs a read: a file-system error or a parse error (SyntaxError: JSON.parse, a pattern from the input) inside it becomes BadInputError with the same message, naming `source`; a BadInputError passes
 * as it is; anything else (TypeError, ReferenceError, RangeError, a plain Error) is ours and is thrown as it is.
 */
export function asBadInput(source, fn) {
  try {
    return fn();
  } catch (e) {
    if (e instanceof BadInputError) throw e;
    if (isSystemError(e) || e instanceof SyntaxError)
      throw new BadInputError(e.message, { source, code: e.code, cause: e });
    throw e;
  }
}
