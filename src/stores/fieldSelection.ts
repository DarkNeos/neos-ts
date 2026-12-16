import { proxy } from "valtio";

import type { Container } from "@/container";

import type {
  CardSelectionOption,
  CardSelectionRequest,
} from "./cardSelectionTypes";
import type { DuelActionInitiator } from "./duelAction";
import { duelSelection, respondToCardSelection } from "./duelSelection";
import { bindFieldCards, resolveFieldCard } from "./fieldCards";

export type FieldSelectionOptions = CardSelectionRequest<CardSelectionOption>;
export const fieldSelection = proxy({
  hint: "",
  other: [] as number[],
  mandatory: [] as number[],
  effects: [] as number[],
});

let refreshCards: (() => void) | undefined;

export function chooseFieldCandidate(
  index: number,
  initiator: DuelActionInitiator = "human",
) {
  if (!duelSelection.canChoose(index)) return;
  const single = duelSelection.state.request?.single;
  duelSelection.toggle(index, single ? null : initiator);
  if (single) duelSelection.submit(initiator);
  else refreshCards?.();
}

export function displayFieldSelection(
  container: Container,
  options: FieldSelectionOptions,
) {
  const resolve = (option: CardSelectionOption) =>
    resolveFieldCard(container, option.location, options.single);
  const cards = options.selectables.map(resolve);
  const mandatory = options.mustSelects.map(resolve);
  if (![...cards, ...mandatory].some(Boolean)) return;

  const indicesByCard = new Map<string, number[]>();
  cards.forEach((card, index) => {
    if (!card) return;
    const indices = indicesByCard.get(card.uuid) ?? [];
    indices.push(index);
    indicesByCard.set(card.uuid, indices);
  });

  const waiting = duelSelection.open(options, (result) => {
    release();
    refreshCards = undefined;
    fieldSelection.effects = [];
    return respondToCardSelection(container, result);
  });
  fieldSelection.hint = [
    container.context.matStore.hint.esHint,
    container.context.matStore.hint.esSelectHint ||
      (options.selectionKind === "tribute"
        ? "请选择要解放的卡片"
        : "请选择卡片"),
  ]
    .filter(Boolean)
    .join(" ");
  fieldSelection.other = cards.flatMap((card, index) => (card ? [] : [index]));
  fieldSelection.mandatory = mandatory.flatMap((card, index) =>
    card ? [] : [index],
  );
  const release = bindFieldCards(
    container,
    [...cards, ...mandatory],
    (card, inspect) => {
      const indices = indicesByCard.get(card.uuid) ?? [];
      const index = indices[0];
      inspect(
        options.selectables[index] ??
          options.mustSelects[
            mandatory.findIndex((c) => c?.uuid === card.uuid)
          ] ??
          card,
      );
      if (!indices.length) return;
      fieldSelection.effects = indices.length > 1 ? indices : [];
      if (indices.length === 1) chooseFieldCandidate(index);
      else {
        const selected = duelSelection.state.selected[0];
        if (
          options.isChain &&
          selected !== undefined &&
          !indices.includes(selected)
        )
          chooseFieldCandidate(selected);
      }
    },
    () => duelSelection.reset(),
  );
  refreshCards = () => {
    for (const indices of indicesByCard.values()) {
      const card = cards[indices[0]]!;
      card.selectInfo = {
        selected: indices.some(
          (i) =>
            options.selectables[i].selected ||
            duelSelection.state.selected.includes(i),
        ),
        selectable: indices.some(
          (i) => !options.selectables[i].selected && duelSelection.canChoose(i),
        ),
        response:
          indices.length === 1
            ? options.selectables[indices[0]].response
            : undefined,
      };
    }
    for (const card of mandatory)
      if (card) card.selectInfo = { selected: true, selectable: false };
  };
  refreshCards();
  return waiting;
}
