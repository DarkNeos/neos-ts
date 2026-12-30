import type { AudioActionType } from "@/infra/audio";
import type { callCardMove } from "@/ui/Duel/PlayMat/Card";
import type { displayPhaseBanner } from "@/ui/Duel/PlayMat/PhaseBanner";
import type { displaySummonEffect } from "@/ui/Duel/PlayMat/SummonEffect";

export interface DuelPresentation {
  sound(effect: AudioActionType): void;
  delay(ms: number): Promise<void> | void;
  move: typeof callCardMove;
  phase: typeof displayPhaseBanner;
  summon: typeof displaySummonEffect;
  shuffleHand(
    uuid: string,
    signal: AbortSignal,
    onCovered: () => void,
  ): Promise<void>;
  // Keep compound UI work lazy, including timers and cancellation listeners.
  run(effect: () => Promise<unknown> | void): Promise<unknown> | void;
}

const skip = async () => {};
export const silentPresentation: DuelPresentation = {
  sound() {},
  delay() {},
  move: skip,
  phase: skip,
  summon: skip,
  async shuffleHand(_uuid, signal, onCovered) {
    // The card identity still changes even when no animation runs.
    if (!signal.aborted) onCovered();
  },
  run() {},
};
