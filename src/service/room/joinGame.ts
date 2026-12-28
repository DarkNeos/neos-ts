import { ygopro } from "@/api";
import { Container } from "@/container";
import { liveProgress } from "@/infra/diagnostics";
import i18next from "@/infra/i18n";

export default function handleJoinGame(
  container: Container,
  message: Extract<ygopro.YgoStocMsg, { msg: "stoc_join_game" }>,
) {
  const context = container.context;
  const training = context.trainingStore.session;
  const info = message.stoc_join_game;
  // 以服务端回包为准检查单局、跳过卡组检查、不洗牌和起手数量。
  // 失败时不标记 joined，让连接等待流程显示规则错误并关闭连接。
  if (
    training &&
    (info.mode !== 0 ||
      !info.no_check_deck ||
      (training.noShuffle && !info.no_shuffle_deck) ||
      info.start_hand !== training.handSize)
  ) {
    const error =
      info.mode !== 0
        ? i18next.t("Errors:Single")
        : !info.no_check_deck
        ? i18next.t("Errors:Check")
        : training.noShuffle && !info.no_shuffle_deck
        ? i18next.t("Errors:Shuffle")
        : i18next.t("Errors:HandSize");
    context.trainingStore.error = error;
    context.roomStore.errorMsg = error;
    return;
  }
  context.roomStore.rules = info;
  const seconds = message.stoc_join_game.time_limit;
  context.roomStore.timeLimit = seconds >= 0 ? seconds : null;
  context.roomStore.mode = info.mode;
  context.roomStore.lflist = info.lflist >>> 0;
  context.roomStore.joined = true;
  liveProgress(container.conn, "room_joined");
}
