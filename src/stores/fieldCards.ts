import { proxy } from "valtio";

import { ygopro } from "@/api";
import type { Container } from "@/container";

import type { CardSelectionOption } from "./cardSelectionTypes";
import type { CardType } from "./cardStore";
import { uiScope } from "./duelDialogs";

type Inspect = (card: CardSelectionOption | CardType) => void;
type FieldClick = (card: CardType, inspect: Inspect) => void;

const createField = () =>
  proxy({
    reset: undefined as (() => void) | undefined,
    active: false,
    click: undefined as FieldClick | undefined,
  });
export const fieldInteraction = uiScope.use(createField);
export function getField(container: Container) {
  return container.context.scope.use(createField);
}

export function resetFieldPrompt(container: Container) {
  getField(container).reset?.();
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
  const fieldInteraction = getField(container);
  for (const card of container.context.cardStore.inner)
    card.idleInteractivities = [];
  fieldInteraction.click = handle;
  fieldInteraction.reset = close;
  fieldInteraction.active = true;
  return () => {
    if (fieldInteraction.click !== handle) return;
    for (const card of cards)
      if (card) card.selectInfo = { selectable: false, selected: false };
    fieldInteraction.click = undefined;
    fieldInteraction.reset = undefined;
    fieldInteraction.active = false;
  };
}
