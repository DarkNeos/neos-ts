export type AgentMode = "practice" | "ai" | "training";
export type SessionSource =
  | AgentMode
  | "harness-host"
  | "harness-opponent"
  | "athletic"
  | "entertain"
  | "private"
  | "watch"
  | "custom"
  | "replay";

// Also validate untyped joinRoom input. A password never grants access.
export function allowsAgent(source: unknown): source is AgentMode {
  return source === "practice" || source === "ai" || source === "training";
}
