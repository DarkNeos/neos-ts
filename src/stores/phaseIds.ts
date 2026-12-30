import { ygopro } from "@/api";
import Phase = ygopro.StocGameMessage.MsgNewPhase.PhaseType;
export const phaseIds: Partial<Record<Phase, string>> = {
  [Phase.DRAW]: "draw",
  [Phase.STANDBY]: "standby",
  [Phase.MAIN1]: "main1",
  [Phase.BATTLE_START]: "battle",
  [Phase.BATTLE_STEP]: "battle",
  [Phase.DAMAGE]: "battle",
  [Phase.DAMAGE_GAL]: "battle",
  [Phase.BATTLE]: "battle",
  [Phase.MAIN2]: "main2",
  [Phase.END]: "end",
};
