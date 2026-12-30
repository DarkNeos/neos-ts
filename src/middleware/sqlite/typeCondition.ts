export type TypeMatch = "any" | "all";

// Each option is one flag. A matching card may also carry other flags.
export function typeCondition(types: number[], match: TypeMatch = "any") {
  return types
    .map((type) => `(type & ${type}) > 0`)
    .join(match === "all" ? " AND " : " OR ");
}
