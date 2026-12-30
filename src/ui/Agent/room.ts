import { v4 as uuid } from "uuid";
import { subscribe } from "valtio";

import { getUIContainer, hasUIConnection } from "@/container/compat";
import { allowsAgent } from "@/container/sessionSource";
import { duelPrompts, expectDuel } from "@/service/duel/agent/bridge";
import type {
  Receipt,
  RoomAction as Action,
  RoomControls as Controls,
} from "@/service/room/actions";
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

type Step = { action: Action; requestId: string } | { action: "duel" };

const changed = new EventTarget();
let controls: Controls | undefined;

// Bind after deck sync. Rerenders preserve request IDs.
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
  const clearArrival = expectDuel(container);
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
  changed.addEventListener("change", inspect);
  duelPrompts.addEventListener("prompt", inspect);
  duelPrompts.addEventListener("finish", stop);
  signal.addEventListener("abort", stop, { once: true });
  function stop() {
    if (!active) return;
    active = false;
    clearArrival();
    subscriptions.forEach((fn) => fn());
    changed.removeEventListener("change", inspect);
    duelPrompts.removeEventListener("prompt", inspect);
    duelPrompts.removeEventListener("finish", stop);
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
      signal.aborted ||
      !hasUIConnection() ||
      getUIContainer() !== container ||
      container.conn.cancelled ||
      connectionStore.generation !== generation ||
      connectionStore.phase !== "connected" ||
      connectionStore.offline ||
      !allowsAgent(container.source) ||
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
    if (
      !other?.name ||
      !controls.deck ||
      JSON.stringify(controls.deck) !== deckVersion
    )
      return;
    return (["ready", "start", "chooseHand", "chooseTurn"] as const).find(
      controls.available,
    );
  }

  function inspect() {
    if (!active) return;
    const cmd = action();
    if (!active) return;
    if (
      pending?.action !== cmd ||
      pending?.generation !== roomStore.choiceGeneration
    ) {
      // Transient eligibility changes cannot acknowledge earlier sends.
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
    submit(cmd: Action, requestId: string, value?: string): Receipt {
      inspect();
      if (
        !active ||
        !controls ||
        !pending ||
        pending.sent ||
        requestId !== pending.requestId
      )
        return "rejected";
      if (pending.action !== cmd) {
        stop();
        return "rejected";
      }
      pending.sent = true;
      if (cmd === "ready" || cmd === "start") submitted.add(cmd);
      const result = controls.submit(cmd, value);
      if (result !== "submitted") stop();
      return result;
    },
  };
}
