import { proxy } from "valtio";

import { sendSelectCounterResponse, type ygopro } from "@/api";
import { currentUIContainer, getUIContainer } from "@/container/compat";
import { DuelChoice } from "@/stores/duelChoice";
import { openCounters } from "@/stores/duelPrompts";
import {
  bindFieldCards,
  resetFieldPrompt,
  resolveFieldCard,
} from "@/stores/fieldCards";

import type { Offer } from "./agent/bridge";
import { counterDialog } from "./agent/dialogs";

interface CounterRequest {
  counterType: number;
  min: number;
  options: { code: number; max: number; location?: ygopro.CardLocation }[];
}

export const counterState = proxy({
  request: undefined as CounterRequest | undefined,
  payment: undefined as ReturnType<typeof openCounters> | undefined,
  focused: -1,
  onBoard: false,
  other: [] as number[],
});
let release: (() => void) | undefined;
const choice = new DuelChoice<number[]>(() => {
  const close = release;
  release = undefined;
  counterState.request = undefined;
  counterState.payment = undefined;
  close?.();
});

export function resetCounters() {
  choice.reset();
}

export function displayCheckCounterModal(
  request: CounterRequest,
  container = getUIContainer(),
  offer?: Offer,
) {
  const { conn } = container;
  const eligible = () =>
    currentUIContainer() === container && !conn.cancelled && !conn.isClosed();
  if (!eligible()) return;
  resetFieldPrompt();
  const cards = request.options.map((option) =>
    resolveFieldCard(container, option.location),
  );
  const payment = openCounters(
    choice,
    request,
    {
      eligible,
      respond: (counts) => sendSelectCounterResponse(conn, counts),
    },
    refresh,
  );
  function refresh() {
    if (!payment.current()) return;
    cards.forEach((card, i) => {
      if (card)
        card.selectInfo = {
          selectable: request.options[i].max > 0,
          selected: payment.state.counts[i] > 0,
        };
    });
  }
  Object.assign(counterState, {
    request,
    payment,
    focused: -1,
    onBoard: cards.some(Boolean),
    other: cards.flatMap((card, i) => (card ? [] : [i])),
  });
  if (counterState.onBoard) {
    release = bindFieldCards(
      container,
      cards,
      (card, inspect) => {
        const index = cards.findIndex((c) => c?.uuid === card.uuid);
        inspect(card);
        if (index < 0 || !payment.current()) return;
        counterState.focused = index;
        payment.pick(index);
      },
      payment.cancel,
    );
    refresh();
  }
  offer?.(counterDialog(container, payment, request));
  return payment.result;
}
