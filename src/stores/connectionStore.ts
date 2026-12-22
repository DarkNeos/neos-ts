import { proxy } from "valtio";

import type { Arena } from "@/api/mycard/match";

export type ConnectionPhase =
  | "idle"
  | "matching"
  | "initializing"
  | "connecting"
  | "joining"
  | "resuming"
  | "connected"
  | "ended"
  | "disconnected"
  | "error";

export const connectionStore = proxy({
  phase: "idle" as ConnectionPhase,
  arena: undefined as Arena | undefined,
  generation: 0,
  catchingUp: false,
  layoutRevision: 0,
  setCatchingUp(active: boolean) {
    if (connectionStore.catchingUp === active) return;
    connectionStore.catchingUp = active;
    // 即使 React 合并了开始和结束两次变更，也要按最新局面重新定位卡片。
    if (!active) connectionStore.layoutRevision++;
  },
  message: "",
  offline: typeof navigator !== "undefined" && navigator.onLine === false,
  returnedFromBackground: false,
  set(phase: ConnectionPhase, message = "") {
    if (phase === "idle" || phase === "error")
      connectionStore.setCatchingUp(false);
    if (phase === "idle") connectionStore.layoutRevision = 0;
    connectionStore.phase = phase;
    connectionStore.message = message;
    connectionStore.returnedFromBackground = false;
  },
});
