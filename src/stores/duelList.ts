import { proxy } from "valtio/vanilla";

import type { DuelActionInitiator } from "./duelAction.ts";
import type { DuelChoice } from "./duelChoice.ts";

export type ListRequest = NonNullable<ReturnType<DuelChoice<number[]>["open"]>>;

interface Entry {
  response: number;
}

export function toggleOption(
  selected: readonly number[],
  response: number,
  count: number,
) {
  if (selected.includes(response))
    return selected.filter((item) => item !== response);
  return count === 1 ? [response] : [...selected, response];
}

export function optionMask(values: number[]) {
  return values.reduce((mask, value) => mask | value, 0);
}

export function sortRanks(order: number[]) {
  if (!order.length) return [255];
  // The wire carries the rank of each original index.
  const ranks = new Array<number>(order.length);
  order.forEach((index, rank) => {
    ranks[index] = rank;
  });
  return ranks;
}

export function openDuelList(
  choice: DuelChoice<number[]>,
  options: readonly Entry[],
  count: number,
  adapter: {
    kind?: "sort" | "option";
    respond(values: number[]): boolean;
    eligible?(): boolean;
    signal?: AbortSignal;
  },
) {
  const offered = new Set(options.map((option) => option.response));
  const sort = adapter.kind === "sort";
  const request = choice.open({
    ...adapter,
    validate: (values) =>
      (sort && !values.length) ||
      (values.length === count &&
        new Set(values).size === count &&
        values.every(
          (value) =>
            offered.has(value) &&
            (!sort || (Number.isInteger(value) && value >= 0 && value < count)),
        )),
  });
  if (!request) return;
  const list = proxy({
    count,
    selected: [] as number[],
    // A manual multi-select can temporarily exceed the limit. Only offer
    // removal to a controller until the answer fits again.
    available(response: number) {
      return (
        offered.has(response) &&
        (count === 1 ||
          list.selected.length < count ||
          list.selected.includes(response))
      );
    },
    toggle(response: number, initiator: DuelActionInitiator = "human") {
      if (!request.editable() || !offered.has(response)) return false;
      list.selected = toggleOption(list.selected, response, count);
      request.edited(initiator);
      return true;
    },
    clear() {
      if (!request.editable() || !list.selected.length) return false;
      list.selected = [];
      request.edited("human");
      return true;
    },
    submit(initiator: DuelActionInitiator = "human") {
      return (
        list.selected.length === count &&
        request.submit([...list.selected], initiator)
      );
    },
    quick(response: number, initiator: DuelActionInitiator = "human") {
      return count === 1 && request.submit([response], initiator);
    },
    keep(initiator: DuelActionInitiator = "human") {
      return sort && request.submit([], initiator);
    },
    fill() {
      return (
        sort &&
        count > 0 &&
        request.submit([
          ...list.selected,
          ...[...offered].filter((value) => !list.selected.includes(value)),
        ])
      );
    },
  });
  return { request, list };
}

export type DuelList = NonNullable<ReturnType<typeof openDuelList>>["list"];
