import { v4 as uuid } from "uuid";

import type { DatabaseVersionError } from "../resourceCache.ts";

const routes = [
  "home",
  "lobby",
  "build",
  "duel",
  "waiting_room",
  "side",
  "other",
] as const;
export type DiagnosticRoute = (typeof routes)[number];
export function isDiagnosticRoute(value: unknown): value is DiagnosticRoute {
  return routes.some((route) => value === route);
}
export function routeCategory(path: string): DiagnosticRoute {
  switch (path.split("/")[1]) {
    case "":
      return "home";
    case "match":
      return "lobby";
    case "waitroom":
      return "waiting_room";
    case "build":
      return "build";
    case "duel":
      return "duel";
    case "side":
      return "side";
    default:
      return "other";
  }
}

export type DiagnosticEvent =
  | "attempt"
  | "room_joined"
  | "game_started"
  | "turn_changed"
  | "phase_changed"
  | "status"
  | "game_ended"
  | "left"
  | "connection_closed"
  | "connection_error"
  | "route_error"
  | "script_error"
  | "unhandled_rejection"
  | "resource_error"
  | "render_error";
export type ErrorKind =
  | DatabaseVersionError["kind"]
  | "TypeError"
  | "ReferenceError"
  | "SyntaxError"
  | "RangeError"
  | "Error"
  | "ws_timeout"
  | "ws_closed"
  | "ws_error"
  | "dispatch_error"
  | "other";
export interface CaseEvent {
  seq: number;
  route: DiagnosticRoute;
  event: DiagnosticEvent;
  error_kind?: ErrorKind;
  game_no?: number;
  turn?: number;
  phase?: string;
}

export function createCase(id: string = uuid()) {
  return {
    id,
    seq: 0,
    caught: new WeakSet<object>(),
    regular: [] as number[],
    errors: [] as number[],
  };
}
export type DiagnosticCase = ReturnType<typeof createCase>;
interface RecentCase {
  id: string;
  route: DiagnosticRoute;
  time: number;
}
const historyKey = "neos.diagnostics.recent";
const week = 7 * 86400000;
const uuidPattern =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export function isCaseId(value: unknown): value is string {
  return typeof value === "string" && uuidPattern.test(value);
}
export function recentCases(): RecentCase[] {
  try {
    const now = Date.now();
    const original = localStorage.getItem(historyKey);
    const records = JSON.parse(original ?? "[]");
    if (!Array.isArray(records)) return [];
    const items: RecentCase[] = records.filter(
      (item) =>
        item &&
        isCaseId(item.id) &&
        routes.includes(item.route) &&
        Number.isFinite(item.time) &&
        item.time <= now &&
        now - item.time < week,
    );
    if (items.length !== records.length)
      localStorage.setItem(historyKey, JSON.stringify(items));
    return items;
  } catch {
    return [];
  }
}
export function rememberCase(id: string, route: DiagnosticRoute) {
  try {
    const items = recentCases().filter((item) => item.id !== id);
    localStorage.setItem(
      historyKey,
      JSON.stringify([{ id, route, time: Date.now() }, ...items].slice(0, 100)),
    );
  } catch {
    /* The current case ID stays available in memory. */
  }
}
