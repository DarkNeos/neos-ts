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
// Direct harness calls can span page evaluations. Avoid reusing the same
// request numbers when a controller accidentally changes documents or tabs.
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
  session?.stop(reason);
  if (reason === "unsupported" || reason === "retry")
    duelPrompts.dispatchEvent(new Event("yield"));
}

let offered: AbortController | undefined;

function retireOffer() {
  offered?.abort();
  offered = undefined;
  delete window.neosDuelAgent;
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
  // Bind identity when the server publishes the prompt. A later session may
  // only borrow this identity, never reassign the prompt to another player.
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
  // A player can consume the request long before the next server packet.
  // A failed send can still roll the last placement back in the same array.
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

// Direct CDP evaluations need no saved object ID. A client wanting an
// exclusive remote handle (including the CLI) can use attach instead.
function exposeBridge() {
  // Only a projected choice is a valid room handoff. This guard also runs
  // on release, so a now unsupported prompt cannot re-advertise itself.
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
      direct?.stop();
    },
  };
  // The CLI may already hold this object but still be waiting to call
  // attach. Manual input retires even that as-yet-unclaimed reference.
  offered = new AbortController();
  onPlayerInput(offered.signal, () => {
    retireOffer();
    if (pending?.current()) exposeBridge();
  });
  window.neosDuelAgent = Object.freeze(bridge);
  duelPrompts.dispatchEvent(new Event("prompt"));
}

function startSession(permission: Permission): DuelAgent | null {
  if (session || !pending || !pending.current()) return null;
  const { container, valid } = pending;
  const { matStore: mat, roomStore: room } = container.context;
  const project = createProjection(container);
  // Reattaching to an unanswered prompt must not revive a previous answer.
  pending.id = ++serial;
  const cleanup = new AbortController();
  const subscriptions: (() => void)[] = [];
  // Preserve two seconds for the player only while their finite server clock
  // is running. Incoming clock corrections must never extend the session lifetime.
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
  // Switching to the terminal is part of attaching. Actual keyboard input
  // in the duel still takes control back before the page handles it.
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
