import { fetchCard, ygopro } from "@/api";
import { Container } from "@/container";
import { AudioActionType, playEffect } from "@/infra/audio";
import { type CardType, replayStore } from "@/stores";
import { registerDuelDialogReset } from "@/stores/duelDialogs";
import { callCardConfirm } from "@/ui/Duel/PlayMat/Card";

import { offerFor } from "./agent/bridge";
import { displayConfirmCardsModal } from "./decisions";
import { retireRequest } from "./request";

export default async (
  container: Container,
  confirmCards: ygopro.StocGameMessage.MsgConfirmCards,
) => {
  if (container.conn.cancelled) return;
  const context = container.context;
  const isDeckTop = confirmCards.is_decktop || confirmCards.extraTop;
  // 顶部确认按牌堆最高序号起取卡，协议中的排列表示从顶端开始的顺序。
  const deck = isDeckTop
    ? context.cardStore
        .at(
          confirmCards.extraTop ? ygopro.CardZone.EXTRA : ygopro.CardZone.DECK,
          confirmCards.player,
        )
        .filter(
          (c) =>
            !confirmCards.extraTop ||
            [
              ygopro.CardPosition.FACEDOWN_ATTACK,
              ygopro.CardPosition.FACEDOWN_DEFENSE,
              ygopro.CardPosition.FACEDOWN,
            ].includes(c.location.position),
        )
        .slice()
        .sort((a, b) => b.location.sequence - a.location.sequence)
    : [];
  const targets: CardType[] = [];

  for (const [index, card] of confirmCards.cards.entries()) {
    const target = isDeckTop
      ? deck[index]
      : context.cardStore.at(card.location, card.controller, card.sequence);
    if (!target) {
      console.warn(`card of ${card} is null`);
      continue;
    }
    if (card.code !== 0) {
      if (target.location.zone === ygopro.CardZone.HAND)
        target.handCode = card.code;
      target.code = card.code;
      if (target.meta.id !== card.code) target.meta = fetchCard(card.code);
    }
    targets.push(target);
    context.historyStore.putConfirmed(context, target.meta.id, target.location);
  }

  if (!targets.length || container.conn.isClosed()) return;
  const controller = new AbortController();
  // 断线或退出时取消尚未结束的展示动画，释放当前消息的等待。
  const unregister = registerDuelDialogReset(() => controller.abort());
  try {
    const { FirstStrike, SecondStrike } =
      ygopro.StocGameMessage.MsgStart.PlayerType;
    const isPlayer =
      context.matStore.selfType === FirstStrike ||
      context.matStore.selfType === SecondStrike;
    if (
      !isDeckTop &&
      !confirmCards.skipPanel &&
      targets.length > 3 &&
      isPlayer &&
      !replayStore.isReplay
    ) {
      playEffect(AudioActionType.SOUND_REVEAL);
      // 只等待本地确认，不向服务器发送选卡响应。
      retireRequest(container);
      await displayConfirmCardsModal(
        targets,
        offerFor(container),
        confirmCards.cards.map((card) => card.code),
      );
    } else {
      // 同一牌堆的卡片逐张展示，上一张收回后再展示下一张，避免重叠遮挡。
      for (const target of targets) {
        if (controller.signal.aborted || container.conn.isClosed()) break;
        playEffect(AudioActionType.SOUND_REVEAL);
        await callCardConfirm(target.uuid, { signal: controller.signal });
        if (target.code === 0) target.meta = { id: 0, data: {}, text: {} };
      }
    }
  } finally {
    unregister();
  }
};
