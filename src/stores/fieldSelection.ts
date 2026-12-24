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

  // The mixed gallery can show several effects of one card before the
  // player taps its slot. Number them in the same order as the slot menu.
  const effectNumbers: (number | undefined)[] = [];
  for (const indices of indicesByCard.values()) {
    if (indices.length < 2) continue;
    indices.forEach((index, i) => {
      effectNumbers[index] = i + 1;
    });
  }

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
