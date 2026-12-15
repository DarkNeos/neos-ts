import { proxy } from "valtio";

export type ConnectionPhase =
  | "idle"
  | "matching"
  | "initializing"
  | "connecting"
  | "joining"
  | "resuming"
  | "connected"
  | "disconnected"
  | "error";

export const connectionStore = proxy({
  phase: "idle" as ConnectionPhase,
  generation: 0,
  catchingUp: false,
  message: "",
  offline: typeof navigator !== "undefined" && navigator.onLine === false,
  returnedFromBackground: false,
  set(phase: ConnectionPhase, message = "") {
    if (phase === "idle" || phase === "error")
      connectionStore.catchingUp = false;
    connectionStore.phase = phase;
    connectionStore.message = message;
    connectionStore.returnedFromBackground = false;
  },
});
