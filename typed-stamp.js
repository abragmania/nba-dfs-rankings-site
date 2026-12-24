// The stamp a typed minutes pin carries, { at, role }: when it was written and the man's role then. Kept from the retired typed-aside.js (Adam 6:23 PM 12-23 removed the rule that set a typed number
// aside on a role change) because the stamps still mark which pins a what-if put on (whatif-rule.js takes off only a pin carrying the what-if's own stamp), and older saved files carry them, so every
// reader still checks them. Pure, runs in the browser too.
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
export const STAMP_ROLES = ["starter", "bench_plus", "bench", "oor"];

/** Null when `s` is a well-formed typed stamp { at (ISO, UTC), role (STAMP_ROLES) }, else the reason. */
export function badTypedStamp(s) {
  if (!s || typeof s !== "object" || Array.isArray(s) || Object.keys(s).some((k) => k !== "at" && k !== "role"))
    return "a typed stamp holds only at and role";
  if (typeof s.at !== "string" || !ISO.test(s.at) || !Number.isFinite(Date.parse(s.at)))
    return "a typed stamp's time is not an ISO time";
  return STAMP_ROLES.includes(s.role) ? null : `a typed stamp's role must be one of ${STAMP_ROLES.join(", ")}`;
}
