import { sendHandResult, ygopro } from "@/api";
import { Container } from "@/container";
import { RoomStage } from "@/stores";

export default function handleSelectHand(
  container: Container,
  _: ygopro.YgoStocMsg,
) {
  const context = container.context;
  context.trainingStore.autoHandSent = false;
  // 训练密码 SS 让 AI 固定出剪刀，玩家出石头后可直接选择先后攻。
  if (context.trainingStore.session && !context.trainingStore.manualSetup) {
    if (
      context.roomStore.confirmedSingleSeat !== undefined &&
      sendHandResult(container.conn, "rock")
    ) {
      context.trainingStore.autoHandSent = true;
      context.roomStore.stage = RoomStage.HAND_SELECTED;
      return;
    }
    context.trainingStore.manualSetup = true;
  }
  context.roomStore.requestChoice(RoomStage.HAND_SELECTING);
}
