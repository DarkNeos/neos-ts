import { ygopro } from "@/api";
import { Container } from "@/container";
import { replayStore } from "@/stores/replayStore";

export default (
  container: Container,
  _wait: ygopro.StocGameMessage.MsgWait,
) => {
  for (const card of container.context.cardStore.inner) {
    card.idleInteractivities = [];
  }
  if (!replayStore.isReplay) container.context.matStore.waitingForPlayer = true;
};
