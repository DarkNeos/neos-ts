import { type CaseEvent, isCaseId, isDiagnosticRoute } from "./cases.ts";

const key = "neos.diagnostics.pending";
export const reportLifetime = 300_000;
export interface SavedFailure {
  id: string;
  release: string;
  created: number;
  data: CaseEvent;
}

// This short-lived, tab-local outbox is separate from the seven-day ID history.
// Re-validate stored values before they can become a request after a reload.
const fatalTypes = new Set(["render_error", "route_error"]);
export function isFatal(event: CaseEvent["event"]) {
  return fatalTypes.has(event);
}
const kinds = new Set([
  "TypeError",
  "RangeError",
  "ReferenceError",
  "SyntaxError",
  "Error",
  "other",
]);
const phases = new Set([
  "DRAW",
  "STANDBY",
  "MAIN1",
  "BATTLE_START",
  "BATTLE_STEP",
  "DAMAGE",
  "DAMAGE_GAL",
  "BATTLE",
  "MAIN2",
  "END",
]);
const fields = new Set([
  "seq",
  "event",
  "route",
  "game_no",
  "turn",
  "phase",
  "error_kind",
]);
function positive(value: unknown) {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= 2147483647
  );
}
function valid(value: SavedFailure, now: number) {
  const e = value?.data;
  return (
    isCaseId(value?.id) &&
    typeof value.release === "string" &&
    value.release.startsWith("neos-") &&
    isCaseId(value.release.slice(5)) &&
    Number.isSafeInteger(value.created) &&
    now >= value.created &&
    now - value.created < reportLifetime &&
    e &&
    Object.keys(e).every((field) => fields.has(field)) &&
    isFatal(e.event) &&
    isDiagnosticRoute(e.route) &&
    kinds.has(e.error_kind ?? "") &&
    positive(e.seq) &&
    (e.phase === undefined || phases.has(e.phase)) &&
    (e.turn === undefined || positive(e.turn)) &&
    (e.game_no === undefined || positive(e.game_no))
  );
}

let expiryTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleExpiry(items: SavedFailure[]) {
  clearTimeout(expiryTimer);
  if (items.length) {
    const oldest = Math.min(...items.map((item) => item.created));
    expiryTimer = setTimeout(
      savedFailures,
      Math.max(0, oldest + reportLifetime - Date.now()),
    );
  }
}
function write(items: SavedFailure[]) {
  scheduleExpiry(items);
  try {
    if (items.length) sessionStorage.setItem(key, JSON.stringify(items));
    else sessionStorage.removeItem(key);
  } catch {
    /* Keep delivering in memory when storage is unavailable. */
  }
}
export function savedFailures(): SavedFailure[] {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return [];
    const list = JSON.parse(raw);
    const items = Array.isArray(list)
      ? list.filter((item) => valid(item, Date.now())).slice(-20)
      : [];
    if (!Array.isArray(list) || items.length !== list.length) write(items);
    else scheduleExpiry(items);
    return items;
  } catch {
    write([]);
    return [];
  }
}
export function rememberFailure(item: SavedFailure) {
  if (isFatal(item.data.event)) write([...savedFailures(), item].slice(-20));
}
export function forgetFailure(id: string, data: CaseEvent) {
  if (isFatal(data.event))
    write(
      savedFailures().filter(
        (item) => item.id !== id || item.data.seq !== data.seq,
      ),
    );
}
