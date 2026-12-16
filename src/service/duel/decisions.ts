import { proxy } from "valtio";

import {
  type CardMeta,
  fetchCard,
  searchCards,
  sendSelectEffectYnResponse,
  sendSelectOptionResponse,
  sendSelectPositionResponse,
  sendSortCardResponse,
  type ygopro,
} from "@/api";
import { isDeclarable, isToken } from "@/common";
import { currentUIContainer, getUIContainer } from "@/container/compat";
import { emptySearchConditions } from "@/middleware/sqlite/fts";
import { type CardType, matStore } from "@/stores";
import { DuelChoice } from "@/stores/duelChoice";
import { runDuelCleanup } from "@/stores/duelDialogs";
import {
  type DuelList,
  openDuelList,
  optionMask,
  sortRanks,
} from "@/stores/duelList";
import { openAnswers, openDeclaration } from "@/stores/duelPrompts";

import type { Offer } from "./agent/bridge";
import {
  declarationDialog,
  positionDialog,
  revealDialog,
  yesNoDialog,
} from "./agent/dialogs";
import { listDialog } from "./agent/listDialog";

type Options = { info: string; response: number; card?: CardMeta }[];
interface SortOption {
  meta: CardMeta;
  response: number;
}

function connection() {
  const container = getUIContainer();
  const { conn } = container;
  return {
    conn,
    eligible: () =>
      currentUIContainer() === container && !conn.cancelled && !conn.isClosed(),
  };
}

export const optionState = proxy({
  title: "",
  options: [] as Options,
  min: 1,
  list: undefined as DuelList | undefined,
});
const optionsChoice = new DuelChoice<number[]>(() => {
  optionState.list = undefined;
  optionState.title = "";
  optionState.options = [];
});

function presentOptions(
  title: string,
  options: Options,
  min: number,
  adapter: {
    kind?: "option";
    respond(values: number[]): boolean;
    eligible?(): boolean;
    signal?: AbortSignal;
  },
  offer?: Offer,
) {
  const pending = openDuelList(optionsChoice, options, min, adapter);
  if (!pending) return Promise.resolve(undefined);
  const { request, list } = pending;
  Object.assign(optionState, { title, options, min, list });
  offer?.(
    listDialog(
      request,
      "option",
      () => [matStore.hint.esHint, title].filter(Boolean).join(" "),
      options,
      list,
    ),
  );
  return request.answer.then((values) => values && optionMask(values));
}

export function displayOptionModal(
  title: string,
  options: Options,
  min: number,
  offer?: Offer,
) {
  const { conn, eligible } = connection();
  return presentOptions(
    title,
    options,
    min,
    {
      kind: "option",
      eligible,
      respond: (values) => sendSelectOptionResponse(conn, optionMask(values)),
    },
    offer,
  );
}

export function chooseOption(
  title: string,
  options: Options,
  signal: AbortSignal,
) {
  return presentOptions(title, options, 1, { respond: () => true, signal });
}

export const sortState = proxy({
  options: [] as SortOption[],
  list: undefined as DuelList | undefined,
});
const sortChoice = new DuelChoice<number[]>(() => {
  sortState.list = undefined;
  sortState.options = [];
});

export async function displaySortCardModal(
  options: SortOption[],
  offer?: Offer,
) {
  const { conn, eligible } = connection();
  const { request, list } = openDuelList(sortChoice, options, options.length, {
    kind: "sort",
    eligible,
    respond: (order) => sendSortCardResponse(conn, sortRanks(order)),
  })!;
  Object.assign(sortState, { options, list });
  offer?.(
    listDialog(
      request,
      "sort",
      () => "Choose order",
      options.map(({ meta, response }) => ({
        info: [meta.id, meta.text.name].join(" "),
        response,
      })),
      list,
    ),
  );
  await request.result;
}

// Keep the title and illustration through the exit animation.
export const yesNoState = proxy({
  msg: "",
  code: 0,
  confirmOnly: false,
  request: undefined as ReturnType<typeof openAnswers<boolean>> | undefined,
});
const yesNoChoice = new DuelChoice<boolean>(() => {
  yesNoState.request = undefined;
});

export async function displayYesNoModal(
  msg: string,
  confirmOnly = false,
  code = 0,
  offer?: Offer,
  acknowledge: () => boolean = () => true,
) {
  const { conn, eligible } = connection();
  const request = openAnswers(
    yesNoChoice,
    confirmOnly ? "confirm" : "yesNo",
    confirmOnly ? [true] : [true, false],
    {
      eligible,
      respond: (yes) =>
        confirmOnly ? acknowledge() : sendSelectEffectYnResponse(conn, yes),
    },
  );
  const title = [matStore.hint.esHint, msg].filter(Boolean).join(" ");
  matStore.hint.esHint = undefined;
  Object.assign(yesNoState, { msg: title, code, confirmOnly, request });
  offer?.(yesNoDialog(request, title, code, confirmOnly));
  return (await request.answer) ?? false;
}

export const positionState = proxy({
  code: 0,
  request: undefined as
    | ReturnType<typeof openAnswers<ygopro.CardPosition>>
    | undefined,
});
const positionChoice = new DuelChoice<ygopro.CardPosition>(() => {
  positionState.request = undefined;
  positionState.code = 0;
});

export async function displayPositionModal(
  positions: ygopro.CardPosition[],
  code = 0,
  offer?: Offer,
) {
  const { conn, eligible } = connection();
  const request = openAnswers(positionChoice, "position", positions, {
    eligible,
    respond: (position) => sendSelectPositionResponse(conn, position),
  });
  Object.assign(positionState, { code, request });
  offer?.(positionDialog(request, code));
  await request.result;
}

export const revealState = proxy({
  cards: [] as CardType[],
  request: undefined as ReturnType<typeof openAnswers<boolean>> | undefined,
});
const revealChoice = new DuelChoice<boolean>(() => {
  revealState.request = undefined;
  revealState.cards = [];
});

export async function displayConfirmCardsModal(
  cards: CardType[],
  offer?: Offer,
  codes: number[] = [],
) {
  const owner = getUIContainer();
  const request = openAnswers(revealChoice, "confirm", [true], {
    eligible: () => currentUIContainer() === owner,
    respond: () => true,
  });
  Object.assign(revealState, { cards, request });
  offer?.(revealDialog(request, codes));
  await request.result;
}

export const declarationState = proxy({
  request: undefined as
    | ReturnType<typeof openDeclaration<CardMeta>>
    | undefined,
});
const declarationChoice = new DuelChoice<number>(() => {
  declarationState.request = undefined;
});

export async function displayAnnounceModal(opcodes: number[], offer?: Offer) {
  const { conn, eligible } = connection();
  const request = openDeclaration(
    declarationChoice,
    {
      find: fetchCard,
      search: (query, namesOnly) =>
        searchCards({ query, conditions: emptySearchConditions, namesOnly }),
      legal: (card) =>
        !!card.data.type &&
        !isToken(card.data.type) &&
        isDeclarable(card, opcodes),
    },
    { eligible, respond: (code) => sendSelectOptionResponse(conn, code) },
  );
  declarationState.request = request;
  offer?.(declarationDialog(request));
  await request.result;
}

export function resetDecisions() {
  for (const choice of [
    optionsChoice,
    sortChoice,
    positionChoice,
    yesNoChoice,
    revealChoice,
    declarationChoice,
  ])
    runDuelCleanup(() => choice.reset());
}
