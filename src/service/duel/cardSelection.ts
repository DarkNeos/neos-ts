import type { Container } from "@/container";
import { duelSelection, openCardSelection } from "@/stores/duelSelection";
import { resetFieldPrompt } from "@/stores/fieldCards";
import {
  displayFieldSelection,
  type FieldSelectionOptions,
} from "@/stores/fieldSelection";

import type { Offer } from "./agent/bridge";
import { offerSelection } from "./agent/selection";

export async function selectCards(
  container: Container,
  options: FieldSelectionOptions,
  offer?: Offer,
) {
  if (
    container.conn.cancelled ||
    container.conn.isClosed() ||
    (offer && !offer.current())
  )
    return;
  resetFieldPrompt();
  duelSelection.reset();
  const result =
    displayFieldSelection(container, options) ??
    openCardSelection(container, { ...options, horizontal: true });
  if (offer) offerSelection(container, offer, result);
  await result;
}
