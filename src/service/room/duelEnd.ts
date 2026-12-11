import { ygopro } from "@/api";
import { Container } from "@/container";
import { liveProgress } from "@/infra/diagnostics";

export default function handleDuelEnd(
  container: Container,
  _pb: ygopro.YgoStocMsg,
) {
  container.context.matStore.clearAttack();
  container.context.matStore.stopClock();
  container.context.matStore.duelEnd = true;
  liveProgress(container.conn, "game_ended");
}
