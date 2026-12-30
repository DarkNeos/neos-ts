import { type CardMeta, fetchCard, ygopro } from "@/api";
import { Container } from "@/container";
import { AudioActionType, playEffect } from "@/infra/audio";
import { CardType } from "@/stores";
import { callCardMove, callCardShuffle } from "@/ui/Duel/PlayMat/Card";

type MsgShuffleHandExtra = ygopro.StocGameMessage.MsgShuffleHandExtra;
const { EXTRA, HAND } = ygopro.CardZone;
const { FACEUP, FACEUP_ATTACK, FACEUP_DEFENSE } = ygopro.CardPosition;

const emptyMeta = (): CardMeta => ({ id: 0, data: {}, text: {} });

const setCardCode = (card: CardType, code: number) => {
  if (card.code === code && card.meta.id === code) return;

  card.code = code;
  card.meta = code > 0 ? fetchCard(code) : emptyMeta();
};

const isFaceup = (card: CardType) =>
  [FACEUP, FACEUP_ATTACK, FACEUP_DEFENSE].includes(card.location.position);

export default async (
  container: Container,
  shuffleHandExtra: MsgShuffleHandExtra,
) => {
  if (container.conn.cancelled) return;
  const context = container.context;
  if (!container.context.headless) playEffect(AudioActionType.SOUND_SHUFFLE);
  const { cards: codes, player: controller, zone } = shuffleHandExtra;

  const cards = context.cardStore
    .at(zone, controller)
    .slice()
    .sort((a, b) => a.location.sequence - b.location.sequence);
  const targetCards =
    zone === EXTRA ? cards.filter((card) => !isFaceup(card)) : cards;
  // 洗牌后不能再把发动记录对应到原来那个手牌位置。
  context.matStore.clearChainBindings(targetCards.map((card) => card.uuid));

  const animateHand = zone === HAND && targetCards.length > 1;
  const abort = new AbortController();
  // 服务器正常断开后仍按序处理已收消息，主动退出或回放定位才取消。
  const unregister = context.scope.register(() => abort.abort(), true);
  try {
    await Promise.all(
      targetCards.map((card, index) => {
        const code = codes[index];
        if (code === undefined) {
          console.warn(
            `<ShuffleHandExtra>missing code, controller=${controller}, zone=${zone}, sequence=${card.location.sequence}, codes=${codes}`,
          );
          return;
        }

        const update = () => {
          if (abort.signal.aborted || container.conn.cancelled) return;
          context.cardStore.resetFieldState(card);
          card.shuffleGeneration = (card.shuffleGeneration ?? 0) + 1;
          if (zone === HAND) card.handCode = code;
          setCardCode(card, code);
          card.descriptionHints = {};
        };
        if (animateHand && !context.headless)
          return callCardShuffle(card.uuid, {
            signal: abort.signal,
            onCovered: update,
          });
        update();
        if (!context.headless) return callCardMove(card.uuid);
      }),
    );
  } finally {
    unregister();
  }
};
