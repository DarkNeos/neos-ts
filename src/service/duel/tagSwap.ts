import { v4 as uuid } from "uuid";

import { fetchCard, ygopro } from "@/api";
import type { Container } from "@/container";

import { genCard } from "../utils";

// A tag switch replaces only the active partner's deck, extra deck and hand.
export default function tagSwap(
  { context }: Container,
  m: Extract<ygopro.StocGameMessage, { gameMsg: "tag_swap" }>,
) {
  const { DECK, HAND, EXTRA } = ygopro.CardZone;
  context.roomStore.swapTagPlayer(m.player);
  const zones = [DECK, HAND, EXTRA];
  const old = context.cardStore.inner.filter(
    (c) =>
      c.location.controller === m.player && zones.includes(c.location.zone),
  );
  context.matStore.clearChainBindings(old.map((c) => c.uuid));
  context.cardStore.inner = context.cardStore.inner.filter(
    (c) => !old.includes(c),
  );
  for (const [zone, codes] of [
    [
      DECK,
      Array.from({ length: m.deckCount }, (_, i) =>
        i === m.deckCount - 1 ? m.top : 0,
      ),
    ],
    [HAND, m.hand],
    [EXTRA, m.extra],
  ] as const) {
    codes.forEach((word, sequence) => {
      const code = word & 0x7fffffff;
      const faceup =
        !!(word & 0x80000000) ||
        (zone === EXTRA && sequence >= codes.length - m.faceUpExtra);
      context.cardStore.inner.push(
        genCard({
          uuid: uuid(),
          code,
          meta: fetchCard(code),
          location: new ygopro.CardLocation({
            controller: m.player,
            zone,
            sequence,
            position: faceup
              ? ygopro.CardPosition.FACEUP_ATTACK
              : ygopro.CardPosition.FACEDOWN_DEFENSE,
          }),
          counters: {},
          idleInteractivities: [],
          isToken: false,
          targeted: false,
          selectInfo: { selectable: false, selected: false },
          status: 0,
        }),
      );
    });
  }
}
