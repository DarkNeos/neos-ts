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
import { getUIContainer, isCurrent } from "@/container/compat";
import { emptySearchConditions } from "@/middleware/sqlite/fts";
import { type CardType } from "@/stores";
import { DuelChoice } from "@/stores/duelChoice";
import { type DuelScope, uiScope } from "@/stores/duelDialogs";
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
import { disclosed } from "./agent/visibility";

type Options = { info: string; response: number; card?: CardMeta }[];
interface SortOption {
  location?: ygopro.CardLocation;
  meta: CardMeta;
  response: number;
}

function connection(offer?: Offer) {
  const container = offer?.container ?? getUIContainer();
  const { conn } = container;
  return {
    conn,
    eligible: () => isCurrent(container) && !conn.cancelled && !conn.isClosed(),
  };
}

export function decisionsFor(offer?: Offer) {
  return (offer?.container.context.scope ?? uiScope).use(createDecisions);
}
export function createDecisions(scope: DuelScope) {
  const optionState = proxy({
    title: "",
    options: [] as Options,
    min: 1,
    list: undefined as DuelList | undefined,
  });
  const optionsChoice = new DuelChoice<number[]>(() => {
    optionState.list = undefined;
    optionState.title = "";
    optionState.options = [];
  }, scope);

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
        () =>
          [
            (offer?.container ?? getUIContainer()).context.matStore.hint.esHint,
            title,
          ]
            .filter(Boolean)
            .join(" "),
        options,
        list,
      ),
    );
    return request.answer.then((values) => values && optionMask(values));
  }

  function displayOptionModal(
    title: string,
    options: Options,
    min: number,
    offer?: Offer,
  ) {
    const { conn, eligible } = connection(offer);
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

  function chooseOption(title: string, options: Options, signal: AbortSignal) {
    return presentOptions(title, options, 1, { respond: () => true, signal });
  }

  const sortState = proxy({
    options: [] as SortOption[],
    list: undefined as DuelList | undefined,
  });
  const sortChoice = new DuelChoice<number[]>(() => {
    sortState.list = undefined;
    sortState.options = [];
  }, scope);

  async function displaySortCardModal(options: SortOption[], offer?: Offer) {
    const { conn, eligible } = connection(offer);
    const { request, list } = openDuelList(
      sortChoice,
      options,
      options.length,
      {
        kind: "sort",
        eligible,
        respond: (order) => sendSortCardResponse(conn, sortRanks(order)),
      },
    )!;
    Object.assign(sortState, { options, list });
    offer?.(
      listDialog(
        request,
        "sort",
        () => "Choose order",
        options.map(({ meta, response, location }) => ({
          info: disclosed(offer.container, meta.id, location)
            ? [meta.id, meta.text.name].join(" ")
            : "unknown card",
          response,
        })),
        list,
      ),
    );
    await request.result;
  }

  // Keep the title and illustration through the exit animation.
  const yesNoState = proxy({
    msg: "",
    code: 0,
    confirmOnly: false,
    request: undefined as ReturnType<typeof openAnswers<boolean>> | undefined,
  });
  const yesNoChoice = new DuelChoice<boolean>(() => {
    yesNoState.request = undefined;
  }, scope);

  async function displayYesNoModal(
    msg: string,
    confirmOnly = false,
    code = 0,
    offer?: Offer,
    acknowledge: () => boolean = () => true,
    location?: ygopro.CardLocation,
  ) {
    const { conn, eligible } = connection(offer);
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
    const title = [
      (offer?.container ?? getUIContainer()).context.matStore.hint.esHint,
      msg,
    ]
      .filter(Boolean)
      .join(" ");
    (offer?.container ?? getUIContainer()).context.matStore.hint.esHint =
      undefined;
    Object.assign(yesNoState, { msg: title, code, confirmOnly, request });
    if (offer) {
      const hide = location && !disclosed(offer.container, code, location);
      offer(
        yesNoDialog(
          request,
          hide ? "Activate effect of unknown card?" : title,
          hide ? 0 : code,
          confirmOnly,
        ),
      );
    }
    return (await request.answer) ?? false;
  }

  const positionState = proxy({
    code: 0,
    request: undefined as
      | ReturnType<typeof openAnswers<ygopro.CardPosition>>
      | undefined,
  });
  const positionChoice = new DuelChoice<ygopro.CardPosition>(() => {
    positionState.request = undefined;
    positionState.code = 0;
  }, scope);

  async function displayPositionModal(
    positions: ygopro.CardPosition[],
    code = 0,
    offer?: Offer,
  ) {
    const { conn, eligible } = connection(offer);
    const request = openAnswers(positionChoice, "position", positions, {
      eligible,
      respond: (position) => sendSelectPositionResponse(conn, position),
    });
    Object.assign(positionState, { code, request });
    offer?.(positionDialog(request, code));
    await request.result;
  }

  const revealState = proxy({
    cards: [] as CardType[],
    request: undefined as ReturnType<typeof openAnswers<boolean>> | undefined,
  });
  const revealChoice = new DuelChoice<boolean>(() => {
    revealState.request = undefined;
    revealState.cards = [];
  }, scope);

  async function displayConfirmCardsModal(
    cards: CardType[],
    offer?: Offer,
    codes: number[] = [],
  ) {
    const owner = offer?.container ?? getUIContainer();
    const request = openAnswers(revealChoice, "confirm", [true], {
      eligible: () => isCurrent(owner),
      respond: () => true,
    });
    Object.assign(revealState, { cards, request });
    offer?.(revealDialog(request, codes));
    await request.result;
  }

  const declarationState = proxy({
    request: undefined as
      | ReturnType<typeof openDeclaration<CardMeta>>
      | undefined,
  });
  const declarationChoice = new DuelChoice<number>(() => {
    declarationState.request = undefined;
  }, scope);

  async function displayAnnounceModal(opcodes: number[], offer?: Offer) {
    const { conn, eligible } = connection(offer);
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

  function resetDecisions() {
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

  return {
    optionState,
    displayOptionModal,
    chooseOption,
    sortState,
    displaySortCardModal,
    yesNoState,
    displayYesNoModal,
    positionState,
    displayPositionModal,
    revealState,
    displayConfirmCardsModal,
    declarationState,
    displayAnnounceModal,
    resetDecisions,
  };
}
export const {
  optionState,
  displayOptionModal,
  chooseOption,
  sortState,
  displaySortCardModal,
  yesNoState,
  displayYesNoModal,
  positionState,
  displayPositionModal,
  revealState,
  displayConfirmCardsModal,
  declarationState,
  displayAnnounceModal,
  resetDecisions,
} = uiScope.use(createDecisions);
