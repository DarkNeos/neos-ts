import { subscribe } from "valtio";

import { fetchCard, getCardDisplayName, getStrings, ygopro } from "@/api";
import { isGraveInspectionBlocked } from "@/api/duelHints";
import type { Container } from "@/container";
import { type CardType, HistoryOp, InteractType } from "@/stores";
import { remainingTime } from "@/stores/matStore/clock";

import { cancelPlace, choosePlace } from "../choosePlace";
import { monsterStats } from "./card";
import type {
  Board,
  CardView,
  Choice,
  Decision,
  FieldRef,
  Projection,
  Side,
} from "./session";

const { HAND, DECK, EXTRA, GRAVE, REMOVED, MZONE, SZONE } = ygopro.CardZone;
const { FACEUP, FACEUP_ATTACK, FACEUP_DEFENSE } = ygopro.CardPosition;
function visibleIdentity(card: CardType, side: Side) {
  const { zone, position } = card.location;
  if (!card.code) return false;
  if (zone === HAND) return side === "self" || card.handCode === card.code;
  return (
    [GRAVE, REMOVED, MZONE, SZONE, EXTRA].includes(zone) &&
    [FACEUP, FACEUP_ATTACK, FACEUP_DEFENSE].includes(position)
  );
}

function cardView(
  card: CardType,
  side: Side,
  known: boolean,
  identify: () => string,
): CardView | undefined {
  const { zone, sequence, position } = card.location;
  if (!known && card.location.is_overlay) return;
  if (!known && ![GRAVE, REMOVED, MZONE, SZONE].includes(zone)) return;
  const view: CardView = {
    side,
    zone: ygopro.CardZone[zone],
    sequence,
    position: zone === HAND ? "hand" : ygopro.CardPosition[position],
  };
  if (!known) return view;
  if (card.location.is_overlay) {
    view.position = "material";
    view.overlaySequence = card.location.overlay_sequence;
  }
  view.id = identify();
  view.code = card.code;
  if (card.meta.id === card.code) {
    view.name = getCardDisplayName(card.meta, card.originalData).name?.slice(
      0,
      120,
    );
    view.effect = card.meta.text.desc?.slice(0, 1600);
    Object.assign(view, monsterStats(card.meta.data));
  }
  return view;
}

function commandChoices(
  container: Container,
  views: Map<CardType, CardView>,
  choices: Choice[],
) {
  const { matStore: mat } = container.context;
  for (const action of mat.activeActions.choices()) {
    const {
      card,
      offeredCode,
      activateIndex,
      interactType,
      directAttackAble,
      submit,
    } = action;
    const view = views.get(card);
    const { zone, controller, sequence } = card.location;
    const side = mat.isMe(controller) ? "self" : "opponent";
    const code =
      side === "self" && !isGraveInspectionBlocked(card.location, mat)
        ? offeredCode
        : undefined;
    const identity = view?.id
      ? [view.id, view.name ?? view.code].join(" ")
      : code
      ? [code, fetchCard(code).text.name].join(" ")
      : "set card";
    const target =
      zone === DECK ? "DECK" : ygopro.CardZone[zone] + "[" + sequence + "]";
    const text =
      activateIndex && (view?.id || code) ? getStrings(activateIndex) : "";
    const extra =
      interactType === InteractType.ATTACK && directAttackAble
        ? " (direct attack available)"
        : text
        ? " — " + text
        : "";
    choices.push({
      description:
        [InteractType[interactType], identity, side, target].join(" ") + extra,
      submit,
    });
  }
}

function placeChoices(container: Container, choices: Choice[]) {
  const { matStore, placeStore } = container.context;
  const local =
    placeStore.selectPlaceResponses.length + 1 <
    placeStore.selectPlaceRequiredCount;
  if (placeStore.cancelPlacePlayer !== null) {
    choices.push({
      description: "CANCEL placement",
      submit: (initiator) => cancelPlace(container, initiator),
    });
  }
  for (const zone of [MZONE, SZONE]) {
    for (const who of ["me", "op"] as const) {
      for (const { interactivity } of placeStore.inner[zone][who]) {
        if (
          !interactivity ||
          placeStore.hasPlaceResponse(interactivity.response) ||
          interactivity.interactType !== InteractType.PLACE_SELECTABLE
        )
          continue;
        const { controller, sequence } = interactivity.response;
        const side = matStore.isMe(controller) ? "self" : "opponent";
        choices.push({
          description: `PLACE ${side} ${ygopro.CardZone[zone]}[${sequence}]`,
          local,
          submit: (initiator) =>
            choosePlace(container, interactivity, initiator),
        });
      }
    }
  }
}

/** Project only primitive facts. Never copy raw history, card objects, hints
 * or effect references into the model-facing state. */
export function createProjection(container: Container, signal?: AbortSignal) {
  const { cardStore, matStore: mat, historyStore } = container.context;
  const sideOf = (player: number): Side =>
    mat.isMe(player) ? "self" : "opponent";
  // Materials inherit visibility from the host at the same field slot.
  const known = (card: CardType) => {
    const { controller, zone, sequence, is_overlay } = card.location;
    const side = sideOf(controller);
    if (!is_overlay) return visibleIdentity(card, side);
    const host = cardStore.at(zone, controller, sequence);
    return !!(
      card.code &&
      [MZONE, SZONE].includes(zone) &&
      host &&
      visibleIdentity(host, side)
    );
  };
  const ids = new Map<
    string,
    { id: string; code: number; generation?: number }
  >();
  // Cards can leave and re-enter public view between consecutive prompts.
  if (signal) {
    const retire = () => {
      const gone = new Set(ids.keys());
      // Synchronous array notifications can contain holes during splice.
      cardStore.inner.forEach((card) => {
        const old = ids.get(card.uuid);
        if (!old) return;
        gone.delete(card.uuid);
        if (
          !known(card) ||
          old.code !== card.code ||
          isGraveInspectionBlocked(card.location, mat)
        )
          ids.delete(card.uuid);
      });
      for (const uuid of gone) ids.delete(uuid);
    };
    for (const store of [cardStore, mat.playerHints])
      signal.addEventListener("abort", subscribe(store, retire, true), {
        once: true,
      });
  }
  let serial = 0;
  return (requestId: number, prompt: Decision["prompt"]): Projection => {
    const now = Date.now();
    const clock = mat.timeLimits;
    const seconds = (side: "me" | "op") => {
      const limit = container.context.roomStore.timeLimit;
      if (!limit && !clock.limit) return null;
      if (clock[side] < 0) return limit || null;
      return clock.activePlayer !== null &&
        mat.isMe(clock.activePlayer) === (side === "me")
        ? remainingTime(clock[side], clock.receivedAt, now)
        : clock[side];
    };
    const board: Board = {
      perspective: mat.isMe(0) ? "first" : "second",
      turn: mat.turnCount,
      phase:
        ygopro.StocGameMessage.MsgNewPhase.PhaseType[mat.phase.currentPhase],
      actor: sideOf(mat.currentPlayer),
      life: { self: mat.initInfo.me.life, opponent: mat.initInfo.op.life },
      seconds: { self: seconds("me"), opponent: seconds("op") },
      counts: {
        self: { hand: 0, deck: 0, extra: 0 },
        opponent: { hand: 0, deck: 0, extra: 0 },
      },
      cards: [],
      chains: [],
      events: historyStore.historys
        .slice(-8)
        .map(
          (entry) =>
            `${entry.opponent ? "opponent" : "self"} ${
              HistoryOp[entry.operation]
            }`,
        ),
    };
    const choices: Choice[] = [];
    const views = new Map<CardType, CardView>();
    const field = new Map<string, FieldRef>();
    const visible = new Set<string>();
    // Allocate ids in visible location order, independent of deck storage order.
    const cards = cardStore.inner
      .slice()
      .sort(
        (a, b) =>
          a.location.controller - b.location.controller ||
          a.location.zone - b.location.zone ||
          a.location.sequence - b.location.sequence ||
          Number(a.location.is_overlay) - Number(b.location.is_overlay) ||
          a.location.overlay_sequence - b.location.overlay_sequence,
      );
    for (const card of cards) {
      if (isGraveInspectionBlocked(card.location, mat)) continue;
      const { zone, controller } = card.location;
      const side = sideOf(controller);
      if (card.location.is_overlay && ![MZONE, SZONE].includes(zone)) continue;
      const counts = board.counts[side];
      if (zone === HAND) counts.hand++;
      if (zone === DECK) counts.deck++;
      if (zone === EXTRA) counts.extra++;
      const view = cardView(card, side, known(card), () => {
        visible.add(card.uuid);
        const last = ids.get(card.uuid);
        const generation = card.shuffleGeneration;
        if (last && last.code === card.code && last.generation === generation)
          return last.id;
        const id = `c${++serial}`;
        ids.set(card.uuid, { id, code: card.code, generation });
        return id;
      });
      if (!view) continue;
      board.cards.push(view);
      if (card.location.is_overlay) continue;
      if ([MZONE, SZONE].includes(zone)) {
        const ref: FieldRef = {
          side,
          zone: view.zone,
          sequence: view.sequence,
        };
        if (view.id) ref.id = view.id;
        field.set(card.uuid, ref);
      }
      if (view.id && [MZONE, SZONE].includes(zone)) {
        const n = cardStore.findOverlay(zone, controller, view.sequence).length;
        if (n) view.materialCount = n;
      }
      views.set(card, view);
    }
    for (const uuid of ids.keys()) if (!visible.has(uuid)) ids.delete(uuid);
    // Use only the locations visible on this board, including a face-down
    // target's slot. Never follow an old target into the hand or deck.
    const declaration = mat.attackDeclaration;
    if (declaration) {
      const { attackerUuid, targetUuid, directAttack } = declaration;
      const attacker = field.get(attackerUuid);
      const target =
        targetUuid && !directAttack ? field.get(targetUuid) : undefined;
      if (
        attacker?.zone === "MZONE" &&
        (directAttack || target?.zone === "MZONE")
      )
        board.attackDeclaration = { attacker, directAttack, target };
    }
    board.chains = mat.chainCards.map(
      ({ controller, solved, cardUuid, negated, targets }) => ({
        side: sideOf(controller),
        solved,
        negated,
        cardId: cardUuid ? ids.get(cardUuid)?.id : undefined,
        targets: targets?.flatMap((uuid) => field.get(uuid) ?? []),
      }),
    );
    if (prompt === "idle" || prompt === "battle") {
      const command = mat.phase.command;
      if (command?.type !== prompt || !mat.isMe(command.player))
        choices.length = 0;
      else {
        commandChoices(container, views, choices);
        for (const phase of mat.activeActions.phases()) {
          choices.push({
            description:
              phase === "shuffle" ? "SHUFFLE hand" : `PHASE ${phase}`,
            submit: (initiator) =>
              mat.activeActions.submitPhase(
                command.id,
                phase,
                undefined,
                initiator,
              ),
          });
        }
      }
    }
    let question: string | undefined;
    if (prompt === "place") {
      const { selectPlaceRequiredCount, selectPlaceResponses } =
        container.context.placeStore;
      question =
        "Choose " +
        (selectPlaceRequiredCount - selectPlaceResponses.length) +
        " more slot(s)";
      placeChoices(container, choices);
    }
    return { board, requestId, prompt, choices, question };
  };
}
