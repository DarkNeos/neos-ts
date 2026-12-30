import { ygopro } from "@/api";
import { Container } from "@/container";
import { AudioActionType } from "@/infra/audio";
import { liveProgress } from "@/infra/diagnostics";

export default (
  container: Container,
  newTurn: ygopro.StocGameMessage.MsgNewTurn,
) => {
  const context = container.context;
  context.presentation.sound(AudioActionType.SOUND_NEXT_TURN);
  const player = newTurn.player;
  context.matStore.currentPlayer = player;
  context.matStore.turnCount = context.matStore.turnCount + 1;
  liveProgress(container.conn, "turn_changed", {
    turn: context.matStore.turnCount,
  });
};
