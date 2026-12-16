import { DatabaseVersionError } from "../resourceCache";
import {
  type CaseEvent,
  createCase,
  type DiagnosticCase,
  type DiagnosticEvent,
  type DiagnosticRoute,
  type ErrorKind,
  recentCases,
  rememberCase,
  routeCategory,
} from "./cases";
import { enqueue, flushDiagnostics, resumeDiagnostics } from "./delivery";

type Stage = Pick<CaseEvent, "game_no" | "turn" | "phase">;
interface LiveCase {
  record: DiagnosticCase;
  connection?: object;
  stage: Stage;
  failed: boolean;
  ended: boolean;
}
let live: LiveCase | undefined;
let shown: { record: DiagnosticCase; route: DiagnosticRoute } | undefined;

export function showPage(record: DiagnosticCase, route: DiagnosticRoute) {
  shown = { record, route };
}
export function hidePage(record: DiagnosticCase) {
  if (shown?.record === record) shown = undefined;
}
function currentRoute() {
  return shown?.route ?? routeCategory(location.pathname);
}
export function activeId() {
  return live?.record.id;
}
export function caseFor(route: DiagnosticRoute, page: DiagnosticCase) {
  return live && ["duel", "waiting_room", "side"].includes(route)
    ? live.record
    : page;
}
function reportLive(event: DiagnosticEvent, error_kind?: ErrorKind) {
  if (!live) return;
  const route = currentRoute();
  if (error_kind || event === "attempt") rememberCase(live.record.id, route);
  enqueue(live.record, { ...live.stage, event, route, error_kind });
}

export function beginLive() {
  live = { record: createCase(), stage: {}, failed: false, ended: false };
  reportLive("attempt");
}
export function bindLive(connection: object) {
  if (live) live.connection = connection;
}
export function leaveLive() {
  if (live && !live.failed) reportLive("left");
  live = undefined;
}
export function failLive(kind: ErrorKind, connection?: object) {
  if (!live || live.failed || (connection && connection !== live.connection))
    return;
  live.failed = true;
  reportLive(
    kind === "ws_closed" ? "connection_closed" : "connection_error",
    kind,
  );
}
export function liveProgress(
  connection: object,
  event:
    | "room_joined"
    | "game_started"
    | "turn_changed"
    | "phase_changed"
    | "game_ended",
  state?: Stage,
) {
  if (!live || connection !== live.connection) return;
  if (event === "game_started") {
    live.ended = false;
    live.stage = { game_no: (live.stage.game_no ?? 0) + 1 };
  } else if (event === "game_ended") {
    if (live.ended) return;
    live.ended = true;
  } else Object.assign(live.stage, state);
  reportLive(event);
}

export function pageError(
  record: DiagnosticCase,
  route: DiagnosticRoute,
  event:
    | "resource_error"
    | "route_error"
    | "render_error"
    | "script_error"
    | "unhandled_rejection",
  error: unknown,
  stage: Stage = record === live?.record ? { ...live.stage } : {},
) {
  if (error && typeof error === "object") {
    if (record.caught.has(error)) return;
    // React and the window listener can observe one occurrence in the same turn.
    // Later throws of a cached Error still carry their own stage and sequence.
    if (event !== "script_error" && event !== "unhandled_rejection") {
      record.caught.add(error);
      setTimeout(() => record.caught.delete(error), 0);
    }
  }
  const kind =
    event === "resource_error" && error instanceof DatabaseVersionError
      ? error.kind
      : error instanceof TypeError
      ? "TypeError"
      : error instanceof RangeError
      ? "RangeError"
      : error instanceof ReferenceError
      ? "ReferenceError"
      : error instanceof SyntaxError
      ? "SyntaxError"
      : error instanceof Error
      ? "Error"
      : "other";
  rememberCase(record.id, route);
  enqueue(record, {
    ...stage,
    event,
    error_kind: kind,
    route,
  });
}

export function reportInitializationError(error: unknown) {
  const route = currentRoute();
  const attempt = live && !live.connection && !live.failed ? live : undefined;
  const record =
    attempt?.record ?? caseFor(route, shown?.record ?? createCase());
  if (attempt) attempt.failed = true;
  pageError(record, route, "resource_error", error);
  return record.id;
}

export function watchDiagnostics(signal: AbortSignal) {
  resumeDiagnostics();
  recentCases();
  function globalError(
    event: "script_error" | "unhandled_rejection",
    error: unknown,
  ) {
    const route = currentRoute();
    const record = caseFor(route, shown?.record ?? createCase());
    if (error && typeof error === "object" && record.caught.has(error)) return;
    // React may report the same exception to its boundary in this turn.
    const stage = record === live?.record ? { ...live.stage } : {};
    setTimeout(() => pageError(record, route, event, error, stage), 0);
  }
  window.addEventListener(
    "error",
    (e) => globalError("script_error", e.error),
    { signal },
  );
  window.addEventListener(
    "unhandledrejection",
    (e) => globalError("unhandled_rejection", e.reason),
    { signal },
  );
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) flushDiagnostics();
    },
    { signal },
  );
  const timer = setInterval(() => {
    if (
      !document.hidden &&
      currentRoute() === "duel" &&
      live &&
      !live.failed &&
      !live.ended
    )
      reportLive("status");
  }, 60_000);
  signal.addEventListener("abort", () => clearInterval(timer), { once: true });
}
