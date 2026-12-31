import type { DuelPresentation } from "@/container/presentation";
import { playEffect } from "@/infra/audio";
import { presentationDelay } from "@/infra/presentationDelay";

import { callCardMove, callCardShuffle } from "./PlayMat/Card";
import { displayPhaseBanner } from "./PlayMat/PhaseBanner";
import { displaySummonEffect } from "./PlayMat/SummonEffect";

export const uiPresentation: DuelPresentation = {
  sound: playEffect,
  delay: presentationDelay,
  move: (...args) => callCardMove(...args),
  phase: displayPhaseBanner,
  summon: displaySummonEffect,
  shuffleHand: (uuid, signal, onCovered) =>
    callCardShuffle(uuid, { signal, onCovered }),
  run: (effect) => effect(),
};
