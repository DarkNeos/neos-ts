import { proxy } from "valtio";

import { type DuelAction, onDuelAction } from "../../../stores/duelAction.ts";

export type Mascot = "GPT" | "Claude" | "DeepSeek" | "Robot";
interface Gesture {
  id: number;
  stage: DuelAction["stage"];
}

export const agentMascot = proxy({
  model: null as Mascot | null,
  gestures: [] as Gesture[],
});
let serial = 0;

function appearance(model?: string): Mascot {
  if (typeof model === "string") {
    if (/^gpt(?:-|$)/i.test(model)) return "GPT";
    if (/^claude(?:-|$)/i.test(model)) return "Claude";
    if (/^deepseek(?:-|$)/i.test(model)) return "DeepSeek";
  }
  return "Robot";
}

export function clearMascot() {
  agentMascot.model = null;
  agentMascot.gestures = [];
}

export function finishGesture(id: number) {
  if (agentMascot.gestures[0]?.id === id) agentMascot.gestures.shift();
}

/** Scope the hint to this synchronous choice, including any local edit. */
export function withMascot(
  model: string | undefined,
  signal: AbortSignal,
  send: () => boolean,
) {
  let stage: DuelAction["stage"] | undefined;
  const remove = onDuelAction((action) => {
    if (action.initiator === "agent") stage = action.stage;
  });
  let accepted;
  try {
    accepted = send();
  } finally {
    remove();
  }
  // Successful cleanup can itself end or replace this grant.
  if (accepted && stage && !signal.aborted) {
    const next = appearance(model);
    if (next !== agentMascot.model) {
      agentMascot.model = next;
      agentMascot.gestures = [];
    }
    // Keep the current beat and at most two pending beats.
    const queue = agentMascot.gestures;
    if (queue.length === 3) queue.splice(1, 1);
    queue.push({ stage, id: ++serial });
  }
  return accepted;
}
