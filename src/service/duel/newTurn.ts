import { ygopro } from "@/api";
import { Container } from "@/container";
import { AudioActionType, playEffect } from "@/infra/audio";
import { liveProgress } from "@/infra/diagnostics";

export default (
  container: Container,
  newTurn: ygopro.StocGameMessage.MsgNewTurn,
) => {
  if (!container.context.headless) playEffect(AudioActionType.SOUND_NEXT_TURN);
  const context = container.context;
  const player = newTurn.player;
  context.matStore.currentPlayer = player;
  context.matStore.turnCount = context.matStore.turnCount + 1;
  liveProgress(container.conn, "turn_changed", {
    turn: context.matStore.turnCount,
  });
};
