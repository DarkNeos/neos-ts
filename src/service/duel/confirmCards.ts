import { fetchCard, ygopro } from "@/api";
import { Container } from "@/container";
import { AudioActionType, playEffect } from "@/infra/audio";
import { type CardType, replayStore } from "@/stores";
import { callCardConfirm } from "@/ui/Duel/PlayMat/Card";

import { offerFor, rememberReveal } from "./agent/bridge";
import { decisionsFor } from "./decisions";
import { captureRequest, retireRequest } from "./request";

const { DECK, EXTRA, GRAVE, REMOVED } = ygopro.CardZone;
const isStack = (card: CardType) =>
  [DECK, EXTRA, GRAVE, REMOVED].includes(card.location.zone);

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
  const codes: number[] = [];

  for (const [index, card] of confirmCards.cards.entries()) {
    const target = isDeckTop
      ? deck[index]
      : context.cardStore.at(card.location, card.controller, card.sequence);
    if (!target) {
      console.warn("Missing reveal target");
      continue;
    }
    if (card.code !== 0) {
      if (target.location.zone === ygopro.CardZone.HAND)
        target.handCode = card.code;
      target.code = card.code;
      if (target.meta.id !== card.code) target.meta = fetchCard(card.code);
    }
    targets.push(target);
    codes.push(card.code);
    context.historyStore.putConfirmed(context, target.meta.id, target.location);
  }

  if (!targets.length || container.conn.isClosed()) return;
  const controller = new AbortController();
  // 断线或退出时取消尚未结束的展示动画，释放当前消息的等待。
  const unregister = context.scope.register(() => controller.abort());
  try {
    const { FirstStrike, SecondStrike } =
      ygopro.StocGameMessage.MsgStart.PlayerType;
    const isPlayer =
      context.matStore.selfType === FirstStrike ||
      context.matStore.selfType === SecondStrike;
    const multiple = targets.length > 3;
    const needsDialog = multiple && isPlayer && !replayStore.isReplay;
    if (needsDialog) retireRequest(container);
    const current = captureRequest(container);
    const active = () =>
      !controller.signal.aborted && !container.conn.isClosed() && current();

    // 先按整条消息决定是否分组，最后不足五张的部分也一起翻。
    const spread = multiple && targets.some(isStack);
    const groupSize = spread ? 5 : needsDialog ? targets.length : 1;
    for (let start = 0; start < targets.length; start += groupSize) {
      if (!active()) return;
      const group = targets.slice(start, start + groupSize);
      if (!container.context.headless) playEffect(AudioActionType.SOUND_REVEAL);
      if (!context.headless)
        await Promise.all(
          group.map((target, index) =>
            callCardConfirm(target.uuid, {
              signal: controller.signal,
              spread:
                spread && isStack(target)
                  ? { index, count: group.length }
                  : undefined,
            }),
          ),
        );
      if (!needsDialog) {
        for (const target of group) {
          if (target.code === 0) target.meta = { id: 0, data: {}, text: {} };
        }
      }
    }
    if (!multiple && isPlayer && active()) rememberReveal(container, codes);
    // 所有组归位后只等待一次本地确认，不向服务器发送选卡响应。
    if (needsDialog && active()) {
      const offer = offerFor(container);
      await decisionsFor(offer).displayConfirmCardsModal(targets, offer, codes);
    }
  } finally {
    unregister();
  }
};
