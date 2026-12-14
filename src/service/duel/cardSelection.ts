import type { Container } from "@/container";
import { resetFieldPrompt } from "@/stores/fieldCards";
import {
  displayFieldSelection,
  type FieldSelectionOptions,
} from "@/stores/fieldSelection";
import { displaySelectActionsModal } from "@/ui/Duel/Message/SelectActionsModal";
import { clearSelectInfo } from "@/ui/Duel/utils";

export async function selectCards(
  container: Container,
  options: FieldSelectionOptions,
) {
  if (container.conn.cancelled || container.conn.isClosed()) return;
  resetFieldPrompt();
  clearSelectInfo();
  await (displayFieldSelection(container, options) ??
    displaySelectActionsModal({ ...options, selecteds: [] }));
}
