import { ygopro } from "@/api";
import { Container } from "@/container";
import i18next from "@/infra/i18n";

export default function handResult(
  container: Container,
  message: Extract<ygopro.YgoStocMsg, { msg: "stoc_hand_result" }>,
) {
  const msg = message.stoc_hand_result;
  const context = container.context;
  // 验证固定猜拳确实由服务器执行，否则后续无法保证玩家选择先后攻。
  if (
    context.trainingStore.session &&
    (!context.trainingStore.manualSetup ||
      context.trainingStore.autoHandSent) &&
    (msg.meResult !== ygopro.HandType.ROCK ||
      msg.opResult !== ygopro.HandType.SCISSORS)
  ) {
    const error = i18next.t("Errors:Hands");
    context.trainingStore.error = error;
    context.roomStore.errorMsg = error;
    throw new Error(error);
  }
  const me = context.roomStore.getMePlayer();
  const op = context.roomStore.getOpPlayer();

  if (me && op) {
    me.moraResult = msg.meResult;
    op.moraResult = msg.opResult;
  } else if (
    context.roomStore.selfType !== ygopro.StocTypeChange.SelfType.OBSERVER
  ) {
    console.error("<HandResult>me or op is undefined");
  }
}
