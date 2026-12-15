import { proxy, subscribe } from "valtio";

import { ygopro } from "@/api";
import type { Container } from "@/container";
import { getUIContainer, hasUIConnection } from "@/container/compat";
import { replayStore, RoomStage } from "@/stores";
import { connectionStore } from "@/stores/connectionStore";
import { registerDuelDialogReset } from "@/stores/duelDialogs";
import { fieldInteraction } from "@/stores/fieldCards";

import { createProjection } from "./projection";
import {
  createSession,
  type DuelAgent,
  type Permission,
  type StopReason,
} from "./session";

interface DuelBridge extends Omit<DuelAgent, "stopped"> {
  attach(mode: Permission): DuelAgent | null;
}

declare global {
  interface Window {
    neosDuelAgent?: DuelBridge;
  }
}

export const duelPrompts = new EventTarget();

export function supportsAgent() {
  return (
    /Chrome\//.test(navigator.userAgent) &&
    !/Mobile|Android/.test(navigator.userAgent)
  );
}

export const agentStatus = proxy({
  permission: null as Permission | null,
});
// Randomize the starting request number across documents.
const seed = crypto.getRandomValues(new Uint32Array(2));
let serial = (seed[0] % 65536) * 2 ** 32 + seed[1];
let pending:
  | {
      container: Container;
      kind: "idle" | "place";
      id: number;
      valid: () => boolean;
      current: () => boolean;
      unsubscribe: () => void;
    }
  | undefined;
let session: ReturnType<typeof createSession> | undefined;

function eligible(container: Container) {
  const { matStore: mat, roomStore: room } = container.context;
  const { MAIN1, MAIN2 } = ygopro.StocGameMessage.MsgNewPhase.PhaseType;
  return (
    room.requestedAI &&
    supportsAgent() &&
    location.pathname === "/duel" &&
    !location.search &&
    !location.hash &&
    hasUIConnection() &&
    getUIContainer() === container &&
    connectionStore.phase === "connected" &&
    !connectionStore.offline &&
    !container.conn.cancelled &&
    container.conn.ws.readyState === WebSocket.OPEN &&
    !replayStore.isReplay &&
    room.confirmedSingleSeat !== undefined &&
    room.stage === RoomStage.DUEL_START &&
    !mat.duelEnd &&
    !fieldInteraction.active &&
    [1, 2].includes(mat.selfType) &&
    mat.isMe(mat.currentPlayer) &&
    [MAIN1, MAIN2].includes(mat.phase.currentPhase)
  );
}

export function stopAgent(reason: StopReason = "stopped") {
  if (reason === "stopped" && offered) refreshOffer();
  else session?.stop(reason);
  if (reason === "unsupported" || reason === "retry")
    duelPrompts.dispatchEvent(new Event("yield"));
}

let offered: AbortController | undefined;

function retireOffer() {
  offered?.abort();
  offered = undefined;
  delete window.neosDuelAgent;
}

function refreshOffer() {
  retireOffer();
  exposeBridge();
}

function clearPending() {
  pending?.unsubscribe();
  pending = undefined;
  if (!session) retireOffer();
}

/** Only a blocking prompt belonging to the live UI can take back control. */
export function yieldToPlayer(container: Container) {
  if (!hasUIConnection() || getUIContainer() !== container) return;
  clearPending();
  stopAgent("unsupported");
}

registerDuelDialogReset(() => {
  stopAgent("changed");
  clearPending();
});

/** Called before any presentation await, including on identical replacements. */
export function beforeAgentMessage(
  container: Container,
  kind: string,
  interactive: boolean,
) {
  if (!hasUIConnection() || getUIContainer() !== container) return;
  if (kind === "retry") stopAgent("retry");
  if (kind === "win") duelPrompts.dispatchEvent(new Event("yield"));
  if (kind === "new_phase") stopAgent("phase-changed");
  if (
    pending ||
    ["win", "start", "new_turn", "reload_field", "tag_swap"].includes(kind)
  )
    stopAgent("changed");
  clearPending();
  if (
    interactive &&
    !["select_idle_cmd", "select_place", "select_chain"].includes(kind)
  )
    stopAgent("unsupported");
}

export function publishAgentPrompt(
  container: Container,
  kind: "idle" | "place",
  player: number,
) {
  if (!hasUIConnection() || getUIContainer() !== container) return;
  const {
    matStore: mat,
    placeStore: places,
    roomStore: room,
  } = container.context;
  if (pending) {
    stopAgent("changed");
    clearPending();
  }
  if (!eligible(container) || !mat.isMe(player))
    return stopAgent("unsupported");
  // Freeze identity at publication, including before attachment.
  const seat = room.localSeat;
  const perspective = mat.selfType;
  const identity = room.getMePlayer();
  const name = identity?.name;
  const generation = connectionStore.generation;
  const valid = () =>
    eligible(container) &&
    room.localSeat === seat &&
    room.getMePlayer() === identity &&
    identity?.name === name &&
    mat.selfType === perspective &&
    connectionStore.generation === generation;
  const command = mat.phase.command;
  const responses = places.selectPlaceResponses;
  if (kind === "place" && places.selectPlaceRequiredCount !== 1)
    return stopAgent("unsupported");
  // Manual play can consume a prompt before the next packet.
  const ownsPrompt = () =>
    valid() &&
    (kind === "idle"
      ? command?.type === "idle" && command === mat.phase.command
      : responses === places.selectPlaceResponses);
  const invalidate = () => {
    if (!ownsPrompt()) {
      clearPending();
      stopAgent("changed");
    }
  };
  const subscriptions = [
    connectionStore,
    room,
    mat,
    replayStore,
    fieldInteraction,
  ].map((store) => subscribe(store, invalidate, true));
  if (kind === "place") subscriptions.push(subscribe(places, invalidate, true));
  pending = {
    container,
    kind,
    id: ++serial,
    valid,
    current: () => ownsPrompt() && (kind === "idle" || !responses.length),
    unsubscribe: () => {
      for (const remove of subscriptions) remove();
    },
  };
  if (session) session.publish();
  else exposeBridge();
}

// Only explicit attachments require a retained CDP handle.
function exposeBridge() {
  // Release can re-enter here after all choices disappear.
  if (!pending?.current()) return;
  const { container, id, kind } = pending;
  if (!createProjection(container)(id, kind).choices.length)
    return yieldToPlayer(container);
  let direct: DuelAgent | null = null;
  const bridge: DuelBridge = {
    attach(mode) {
      if (window.neosDuelAgent !== bridge || session) return null;
      if (mode !== "observe" && mode !== "play") return null;
      return startSession(mode);
    },
    observe() {
      direct ??= bridge.attach("play");
      return direct?.observe() ?? null;
    },
    async waitForDecision(after) {
      if (after === undefined) direct ??= bridge.attach("play");
      return direct?.waitForDecision(after) ?? null;
    },
    act(answer, expiresAt) {
      return direct?.act(answer, expiresAt) ?? "rejected";
    },
    stop() {
      if (window.neosDuelAgent === bridge) stopAgent();
    },
  };
  // Invalidate even an unclaimed bridge already captured by the CLI.
  offered = new AbortController();
  onPlayerInput(offered.signal, refreshOffer);
  window.neosDuelAgent = Object.freeze(bridge);
  duelPrompts.dispatchEvent(new Event("prompt"));
}

function startSession(permission: Permission): DuelAgent | null {
  if (session || !pending || !pending.current()) return null;
  const { container, valid } = pending;
  const { matStore: mat, roomStore: room } = container.context;
  const cleanup = new AbortController();
  const project = createProjection(container, cleanup.signal);
  // Reattaching to an unanswered prompt must not revive a previous answer.
  pending.id = ++serial;
  const subscriptions: (() => void)[] = [];
  // Reserve two seconds of the active player clock for takeover.
  const clockDeadline = () => {
    const clock = mat.timeLimits;
    if (
      permission !== "play" ||
      clock.activePlayer === null ||
      !mat.isMe(clock.activePlayer) ||
      clock.me < 0 ||
      !clock.receivedAt ||
      (clock.limit === 0 && !room.timeLimit)
    )
      return Infinity;
    return clock.receivedAt + clock.me * 1000 - 2000;
  };
  const grant = createSession(
    permission,
    () => {
      if (!valid()) return;
      if (!pending) return project(0, "waiting");
      if (pending.container !== container || !pending.current()) return;
      const view = project(pending.id, pending.kind);
      for (const choice of view.choices) {
        const send = choice.submit;
        choice.submit = () => {
          clearPending();
          return send();
        };
      }
      return view;
    },
    () => {
      cleanup.abort();
      for (const remove of subscriptions) remove();
      retireOffer();
      session = undefined;
      agentStatus.permission = null;
      if (pending?.current()) exposeBridge();
    },
    60_000,
    clockDeadline,
  );
  offered?.abort();
  offered = undefined;
  session = grant;
  agentStatus.permission = permission;
  const cancel = () => grant.stop("changed");
  subscriptions.push(subscribe(mat.timeLimits, grant.reschedule));
  for (const store of [
    connectionStore,
    room,
    mat,
    replayStore,
    fieldInteraction,
  ])
    subscriptions.push(
      subscribe(
        store,
        () => {
          if (!valid()) cancel();
        },
        true,
      ),
    );
  onPlayerInput(cleanup.signal, cancel);
  grant.publish();
  return session === grant ? grant.api : null;
}

export function onPlayerInput(signal: AbortSignal, cancel: () => void) {
  // Allow switching to the terminal to start the harness.
  window.addEventListener(
    "keydown",
    (event) => {
      if (["Meta", "Shift", "Alt", "Control", "AltGraph"].includes(event.key))
        return;
      if ((event.metaKey || event.altKey) && event.key === "Tab") return;
      if (event.metaKey && event.code === "Backquote") return;
      cancel();
    },
    { capture: true, signal },
  );
  for (const event of [
    "pointerdown",
    "click",
    "contextmenu",
    "pagehide",
    "popstate",
    "hashchange",
    "offline",
  ]) {
    window.addEventListener(event, cancel, {
      capture: true,
      signal,
    });
  }
}
