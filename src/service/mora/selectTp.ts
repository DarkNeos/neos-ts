import { sendTpResult, ygopro } from "@/api";
import { Container } from "@/container";
import { RoomStage, SideStage } from "@/stores";

export default function handleSelectTp(
  container: Container,
  _: ygopro.YgoStocMsg,
) {
  const context = container.context;
  context.trainingStore.autoTurnSent = false;
  // 训练沿用开始前选择的先后攻，普通对局继续显示手动选择界面。
  const training = context.trainingStore.session;
  if (training && !context.trainingStore.manualSetup) {
    if (
      context.roomStore.confirmedSingleSeat !== undefined &&
      sendTpResult(container.conn, training.first)
    ) {
      context.trainingStore.autoTurnSent = true;
      context.roomStore.stage = RoomStage.TP_SELECTED;
      return;
    }
    context.trainingStore.manualSetup = true;
  }
  if (context.sideStore.stage !== SideStage.NONE) {
    context.sideStore.stage = SideStage.TP_SELECTING;
  } else {
    context.roomStore.requestChoice(RoomStage.TP_SELECTING);
  }
}
