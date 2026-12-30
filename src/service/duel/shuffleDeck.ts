import { fetchCard, ygopro } from "@/api";
import { Container } from "@/container";
import { AudioActionType, playEffect } from "@/infra/audio";
import { registerDuelDialogReset } from "@/stores/duelDialogs";
import { callCardMove, callCardShuffle } from "@/ui/Duel/PlayMat/Card";

import confirmCards from "./confirmCards";

export default async (
  container: Container,
  shuffleDeck: ygopro.StocGameMessage.MsgShuffleDeck,
) => {
  if (container.conn.cancelled) return;
  const context = container.context;
  const operation = shuffleDeck.deckOperation;
  if (operation?.kind === "reverse") {
    context.matStore.deckReserved = !context.matStore.deckReserved;
    if (!context.headless)
      await Promise.all(
        context.cardStore.inner
          .filter(
            (card) =>
              card.location.zone === ygopro.CardZone.DECK &&
              !card.location.is_overlay,
          )
          .map((card) => callCardMove(card.uuid)),
      );
    return;
  }
  const player = shuffleDeck.player;
  const deck = context.cardStore.at(ygopro.CardZone.DECK, player);
  if (operation?.kind === "top") {
    const card = deck
      .slice()
      .sort((a, b) => b.location.sequence - a.location.sequence)[
      operation.offset
    ];
    if (!card) return;
    card.code = operation.code;
    card.meta =
      operation.code > 0
        ? fetchCard(operation.code)
        : { id: 0, data: {}, text: {} };
    card.originalData = { ...card.meta.data };
    card.location.position = operation.faceup
      ? ygopro.CardPosition.FACEUP_ATTACK
      : ygopro.CardPosition.FACEDOWN_DEFENSE;
    if (!container.context.headless) await callCardMove(card.uuid);
    if (operation.code > 0)
      await confirmCards(container, {
        player,
        cards: [
          {
            code: operation.code,
            controller: player,
            location: ygopro.CardZone.DECK,
            sequence: card.location.sequence,
          },
        ],
      });
    return;
  }
  if (!container.context.headless) playEffect(AudioActionType.SOUND_SHUFFLE);
  context.matStore.clearChainBindings(deck.map((card) => card.uuid));
  for (const card of deck) {
    context.cardStore.resetFieldState(card);
    card.descriptionHints = {};
    card.code = 0;
    card.meta = { id: 0, data: {}, text: {} };
    card.originalData = undefined;
    card.location.position = ygopro.CardPosition.FACEDOWN_DEFENSE;
  }
  if (context.headless) return;
  const controller = new AbortController();
  const unregister = registerDuelDialogReset(() => controller.abort());
  try {
    await Promise.all(deck.map((card) => callCardMove(card.uuid)));
    if (
      deck.length < 2 ||
      controller.signal.aborted ||
      container.conn.isClosed()
    )
      return;
    await Promise.all(
      deck.map((card) =>
        callCardShuffle(card.uuid, {
          signal: controller.signal,
          deckSize: deck.length,
        }),
      ),
    );
  } finally {
    unregister();
  }
};
