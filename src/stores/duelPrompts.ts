import { proxy } from "valtio/vanilla";

import { validCounterPayment } from "./counterPayment.ts";
import type { DuelActionInitiator } from "./duelAction.ts";
import type { DuelChoice } from "./duelChoice.ts";

interface Adapter<T> {
  eligible(): boolean;
  respond(value: T): boolean;
}

export function openAnswers<T extends boolean | number>(
  choice: DuelChoice<T>,
  kind: "position" | "yesNo" | "confirm",
  answers: T[],
  adapter: Adapter<T>,
) {
  const request = choice.open({
    ...adapter,
    kind,
    validate: (value) => answers.includes(value),
  })!;
  return { ...request, answers };
}

interface Supply {
  min: number;
  options: { max: number }[];
}

export function openCounters(
  choice: DuelChoice<number[]>,
  supply: Supply,
  adapter: Adapter<number[]>,
  refresh: () => void,
) {
  const request = choice.open({
    ...adapter,
    kind: "counter",
    validate: (counts) => validCounterPayment(counts, supply),
  })!;
  const state = proxy({ counts: supply.options.map(() => 0) });
  const total = () => state.counts.reduce((sum, value) => sum + value, 0);
  function assign(counts: number[], initiator: DuelActionInitiator) {
    if (
      !request.editable() ||
      counts.every((value, index) => value === state.counts[index])
    )
      return false;
    state.counts = counts;
    refresh();
    request.edited(initiator);
    return true;
  }
  function set(
    index: number,
    value: number,
    initiator: DuelActionInitiator = "human",
  ) {
    const option = supply.options[index];
    if (!option || !Number.isInteger(value) || value < 0 || value > option.max)
      return false;
    const counts = [...state.counts];
    counts[index] = value;
    return assign(counts, initiator);
  }
  function canAdjust(index: number, delta: number) {
    const option = supply.options[index];
    return (
      !!option &&
      ((delta === 1 &&
        total() < supply.min &&
        state.counts[index] < option.max) ||
        (delta === -1 && state.counts[index] > 0))
    );
  }
  return {
    ...request,
    state,
    set,
    canAdjust,
    adjust(index: number, delta: number, initiator: DuelActionInitiator) {
      return (
        canAdjust(index, delta) &&
        set(index, state.counts[index] + delta, initiator)
      );
    },
    pick(index: number) {
      if (!supply.options[index]?.max) return false;
      if (supply.min === 1)
        return assign(
          state.counts.map((_, i) => Number(i === index)),
          "human",
        );
      return state.counts[index] === 0 && total() < supply.min && set(index, 1);
    },
    valid: () => validCounterPayment(state.counts, supply),
    submit: (initiator: DuelActionInitiator = "human") =>
      request.submit([...state.counts], initiator),
  };
}

interface DeclarationSource<T> {
  search(text: string, namesOnly: boolean): T[];
  find(code: number): T;
  legal(card: T): boolean;
}

export function openDeclaration<T extends { id: number }>(
  choice: DuelChoice<number>,
  source: DeclarationSource<T>,
  adapter: Adapter<number>,
) {
  const allowed = (card: T) =>
    Number.isSafeInteger(card.id) && card.id > 0 && source.legal(card);
  const valid = (code: number) => {
    if (!Number.isSafeInteger(code) || code <= 0) return false;
    const card = source.find(code);
    return card.id === code && allowed(card);
  };
  const request = choice.open({
    ...adapter,
    kind: "announce",
    validate: valid,
  })!;
  const state = proxy({ selected: undefined as T | undefined });
  function select(card?: T) {
    if (
      !request.editable() ||
      state.selected?.id === card?.id ||
      (card && !valid(card.id))
    )
      return false;
    state.selected = card;
    request.edited("human");
    return true;
  }
  return {
    ...request,
    state,
    select,
    search(text: string, namesOnly = false) {
      return request.current()
        ? source.search(text, namesOnly).filter(allowed)
        : [];
    },
    lookup(code: number) {
      return request.current() && valid(code) ? [source.find(code)] : [];
    },
    confirm() {
      return !!state.selected && request.submit(state.selected.id);
    },
  };
}
