import { proxy } from "valtio";

import type { Container } from "@/container";
import i18next from "@/infra/i18n";

import type {
  CardSelectionOption,
  CardSelectionRequest,
} from "./cardSelectionTypes";
import { duelSelection, openCardSelection } from "./duelSelection";
import { bindFieldCards, resolveFieldCard } from "./fieldCards";

export type FieldSelectionOptions = CardSelectionRequest<CardSelectionOption>;
export const fieldSelection = proxy({
  hint: "",
  fieldTapVersion: 0,
  other: [] as number[],
  mandatory: [] as number[],
  effects: [] as number[],
  effectNumbers: [] as (number | undefined)[],
  galleryOrder: [] as number[],
});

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

  // Keep effects together at the card's first occurrence, even when other
  // responses intervene. The slot menu and gallery use the same numbering.
  const effectNumbers: (number | undefined)[] = [];
  const galleryOrder = cards.flatMap((card, index) => {
    if (!card) return [index];
    const indices = indicesByCard.get(card.uuid)!;
    if (indices[0] !== index) return [];
    if (indices.length > 1) {
      indices.forEach((responseIndex, i) => {
        effectNumbers[responseIndex] = i + 1;
      });
    }
    return indices;
  });

  const waiting = openCardSelection(container, options, {
    refresh: refreshCards,
    close() {
      fieldSelection.effects = [];
      release();
    },
  });
  const controls = duelSelection.controls(duelSelection.state.id);
  fieldSelection.hint = [
    container.context.matStore.hint.esHint,
    container.context.matStore.hint.esSelectHint ||
      (options.selectionKind === "tribute"
        ? i18next.t("Duel:Tribute")
        : i18next.t("Duel:SelectCards")),
  ]
    .filter(Boolean)
    .join(" ");
  fieldSelection.galleryOrder = galleryOrder;
  fieldSelection.effectNumbers = effectNumbers;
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
      if (!controls.current() || !indices.length) return;
      // Reopening the same effect menu need not change any selection.
      fieldSelection.fieldTapVersion++;
      fieldSelection.effects = indices.length > 1 ? indices : [];
      if (indices.length === 1) controls.pick(index);
      else {
        const selected = duelSelection.state.selected[0];
        if (
          options.isChain &&
          selected !== undefined &&
          !indices.includes(selected)
        )
          controls.pick(selected);
      }
    },
    () => duelSelection.reset(),
  );
  function refreshCards() {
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
  }
  refreshCards();
  return waiting;
}
