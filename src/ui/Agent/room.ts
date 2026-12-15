import { v4 as uuid } from "uuid";
import { subscribe } from "valtio";

import { ygopro } from "@/api";
import type { Container } from "@/container";
import { getUIContainer, hasUIConnection } from "@/container/compat";
import { duelPrompts } from "@/service/duel/agent/bridge";
import {
  type IDeck,
  replayStore,
  RoomStage,
  roomStore,
  trainingStore,
} from "@/stores";
import { connectionStore } from "@/stores/connectionStore";
import { deckLibraryStore } from "@/stores/deckLibraryStore";

import { selectedLocal } from "./decks";

type Hand = "rock" | "paper" | "scissors";
interface Controls {
  container: Container;
  deck?: IDeck;
  canStart: boolean;
  ready: () => boolean | "partial";
  start: () => boolean;
  chooseHand: (choice: Hand) => boolean;
  chooseTurn: (first: boolean) => boolean;
}
type Action = "ready" | "start" | "chooseHand" | "chooseTurn";
type Step = { action: Action; requestId: string } | { action: "duel" };
const State = ygopro.StocHsPlayerChange.State;
const changed = new EventTarget();
let controls: Controls | undefined;

// Publish the mounted room's actual callbacks only after its passive deck
// synchronization has finished. A rerender must not create another command.
export function bindRoomControls(value: Controls) {
  controls = value;
  changed.dispatchEvent(new Event("change"));
  return () => {
    if (controls === value) controls = undefined;
  };
}

export function openRoomSession(
  deck: IDeck,
  signal: AbortSignal,
  release: () => void,
) {
  const container = getUIContainer();
  const generation = connectionStore.generation;
  const deckVersion = JSON.stringify(deck);
  const roomId = uuid();
  let seat: number | undefined;
  let player: ReturnType<typeof roomStore.getMePlayer>;
  let opponent: typeof player;
  const submitted = new Set<"ready" | "start">();
  let pending:
    | { action: Action; requestId: string; sent: boolean; generation: number }
    | undefined;
  let resolve: ((step: Step | null) => void) | undefined;
  let active = true;
  const training = trainingStore.session;
  const subscriptions = [
    roomStore,
    connectionStore,
    deckLibraryStore,
    trainingStore,
    replayStore,
  ].map((store) => subscribe(store, inspect, true));
  let deadline = Date.now() + 60000;
  let timer = setTimeout(stop, 60000);
  changed.addEventListener("change", inspect);
  duelPrompts.addEventListener("prompt", inspect);
  duelPrompts.addEventListener("yield", stop);
  signal.addEventListener("abort", stop, { once: true });
  function stop() {
    if (!active) return;
    active = false;
    clearTimeout(timer);
    subscriptions.forEach((fn) => fn());
    changed.removeEventListener("change", inspect);
    duelPrompts.removeEventListener("prompt", inspect);
    duelPrompts.removeEventListener("yield", stop);
    signal.removeEventListener("abort", stop);
    if (
      training &&
      trainingStore.session === training &&
      roomStore.stage !== RoomStage.DUEL_START
    )
      trainingStore.manualSetup = true;
    resolve?.(null);
    resolve = undefined;
    release();
  }

  function action(): Action | undefined {
    const nextSeat = roomStore.confirmedSingleSeat;
    const me = roomStore.getMePlayer();
    if (
      Date.now() >= deadline ||
      signal.aborted ||
      !hasUIConnection() ||
      getUIContainer() !== container ||
      container.conn.cancelled ||
      connectionStore.generation !== generation ||
      connectionStore.phase !== "connected" ||
      connectionStore.offline ||
      !roomStore.requestedAI ||
      !roomStore.joined ||
      roomStore.mode !== 0 ||
      roomStore.errorMsg ||
      replayStore.isReplay ||
      trainingStore.session !== training ||
      trainingStore.manualSetup ||
      deckLibraryStore.selectingId ||
      selectedLocal() !== deck ||
      JSON.stringify(deck) !== deckVersion ||
      (seat !== undefined && (seat !== nextSeat || me !== player))
    ) {
      stop();
      return;
    }
    if (nextSeat === undefined || !me) return;
    seat = nextSeat;
    player = me;
    const other = roomStore.players[1 - seat];
    if (opponent && other !== opponent) {
      stop();
      return;
    }
    if (other?.name) opponent = other;
    if (
      training ||
      location.pathname !== "/waitroom" ||
      controls?.container !== container
    )
      return;
    switch (roomStore.stage) {
      case RoomStage.WAITING:
        if (
          controls.deck &&
          JSON.stringify(controls.deck) === deckVersion &&
          me.state === State.NO_READY &&
          other?.name
        )
          return "ready";
        if (
          controls.canStart &&
          roomStore.isHost &&
          me.state === State.READY &&
          other?.state === State.READY
        )
          return "start";
        break;
      case RoomStage.HAND_SELECTING:
        return "chooseHand";
      case RoomStage.TP_SELECTING:
        return "chooseTurn";
    }
  }

  function inspect() {
    if (!active) return;
    const cmd = action();
    if (!active) return;
    if (
      pending?.action !== cmd ||
      pending?.generation !== roomStore.choiceGeneration
    ) {
      // Temporary ineligibility does not confirm an earlier submission.
      // A repeated hand or turn prompt has an explicit server generation.
      if ((cmd === "ready" || cmd === "start") && submitted.has(cmd))
        return stop();
      pending = cmd
        ? {
            action: cmd,
            requestId: uuid(),
            sent: false,
            generation: roomStore.choiceGeneration,
          }
        : undefined;
    }
    if (!resolve) return;
    let step: Step;
    if (location.pathname === "/duel" && window.neosDuelAgent)
      step = { action: "duel" };
    else if (pending && !pending.sent && controls)
      step = { action: pending.action, requestId: pending.requestId };
    else return;
    const done = resolve;
    resolve = undefined;
    done(step);
    if (step.action === "duel") stop();
  }
  return {
    current() {
      inspect();
      return active;
    },
    roomId,
    stop,
    signal,
    wait() {
      if (!active || resolve) return Promise.resolve(null);
      return new Promise<Step | null>((done) => {
        resolve = done;
        inspect();
      });
    },
    submit(cmd: Action, requestId: string, value?: string) {
      inspect();
      if (
        !active ||
        !controls ||
        !pending ||
        pending.sent ||
        requestId !== pending.requestId
      )
        return "rejected";
      if (
        pending.action !== cmd ||
        (cmd === "chooseHand" &&
          value !== "rock" &&
          value !== "paper" &&
          value !== "scissors") ||
        (cmd === "chooseTurn" && value !== "first" && value !== "second")
      ) {
        stop();
        return "rejected";
      }
      pending.sent = true;
      if (cmd === "ready" || cmd === "start") submitted.add(cmd);
      clearTimeout(timer);
      deadline = Date.now() + 60000;
      timer = setTimeout(stop, 60000);
      try {
        const sent =
          cmd === "chooseHand"
            ? controls.chooseHand(value as Hand)
            : cmd === "chooseTurn"
            ? controls.chooseTurn(value === "first")
            : controls[cmd]();
        if (sent === true) return "submitted";
        stop();
        return sent === "partial" ? "unknown" : "rejected";
      } catch {
        stop();
        return "unknown";
      }
    },
  };
}
