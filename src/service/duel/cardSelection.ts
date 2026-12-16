import type { Container } from "@/container";
import { resetFieldPrompt } from "@/stores/fieldCards";
import {
  displayFieldSelection,
  type FieldSelectionOptions,
} from "@/stores/fieldSelection";
import { displaySelectActionsModal } from "@/ui/Duel/Message/SelectActionsModal";
import { clearSelectInfo } from "@/ui/Duel/utils";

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
  clearSelectInfo();
  const result =
    displayFieldSelection(container, options) ??
    displaySelectActionsModal({ ...options, selecteds: [] });
  if (offer) offerSelection(container, offer, result);
  await result;
}
