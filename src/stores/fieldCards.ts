import { proxy } from "valtio";

import { ygopro } from "@/api";
import type { Container } from "@/container";

import type { CardSelectionOption } from "./cardSelectionTypes";
import type { CardType } from "./cardStore";

type Inspect = (card: CardSelectionOption | CardType) => void;
type FieldClick = (card: CardType, inspect: Inspect) => void;

export const fieldInteraction = proxy({ active: false });
let click: FieldClick | undefined;
let reset: (() => void) | undefined;

export function resetFieldPrompt() {
  reset?.();
}

export function resolveFieldCard(
  container: Container,
  location?: ygopro.CardLocation,
  includeHand = false,
) {
  if (!location || location.is_overlay) return;
  const { MZONE, SZONE, HAND } = ygopro.CardZone;
  if (
    [MZONE, SZONE].includes(location.zone) ||
    (includeHand && location.zone === HAND)
  )
    return container.context.cardStore.find(location);
}

/** Share the board click target and release only the highlights owned by this prompt. */
export function bindFieldCards(
  container: Container,
  cards: readonly (CardType | undefined)[],
  handle: FieldClick,
  close: () => void,
) {
  for (const card of container.context.cardStore.inner)
    card.idleInteractivities = [];
  click = handle;
  reset = close;
  fieldInteraction.active = true;
  return () => {
    if (click !== handle) return;
    for (const card of cards)
      if (card) card.selectInfo = { selectable: false, selected: false };
    click = undefined;
    reset = undefined;
    fieldInteraction.active = false;
  };
}

export function handleFieldClick(card: CardType, inspect: Inspect) {
  if (!click) return false;
  click(card, inspect);
  return true;
}
