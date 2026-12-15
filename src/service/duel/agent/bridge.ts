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

declare global {
  interface Window {
    neosDuelAgent?: { attach(permission: Permission): DuelAgent | null };
  }
}

export const agentStatus = proxy({
  ready: false,
  permission: null as Permission | null,
  attached: false,
});
let serial = 0;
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
  const seat = room.localSeat;
  return (
    room.requestedAI &&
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
    room.joined &&
    room.mode === 0 &&
    room.stage === RoomStage.DUEL_START &&
    !mat.duelEnd &&
    !fieldInteraction.active &&
    (seat === 0 || seat === 1) &&
    room.players[seat]?.isMe === true &&
    room.players.filter((player) => player?.isMe).length === 1 &&
    [1, 2].includes(mat.selfType) &&
    mat.isMe(mat.currentPlayer) &&
    [MAIN1, MAIN2].includes(mat.phase.currentPhase)
  );
}

export function stopAgent(reason: StopReason = "stopped") {
  session?.stop(reason);
}

function clearPending() {
  pending?.unsubscribe();
  pending = undefined;
  agentStatus.ready = false;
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
  // Bind identity when the server publishes the prompt. A later grant may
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
  agentStatus.ready = true;
  session?.publish();
}

export function authorizeAgent(permission: Permission) {
  if (session || !pending || !pending.current()) return;
  const { container, valid } = pending;
  const { matStore: mat, roomStore: room } = container.context;
  const project = createProjection(container);
  // Re-authorizing an unanswered prompt must not revive a previous answer.
  pending.id = ++serial;
  const cleanup = new AbortController();
  const subscriptions: (() => void)[] = [];
  // Preserve two seconds for the player only while their finite server clock
  // is running. Incoming clock corrections must never extend the grant TTL.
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
      delete window.neosDuelAgent;
      session = undefined;
      agentStatus.permission = null;
      agentStatus.attached = false;
    },
    60_000,
    clockDeadline,
  );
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
    { capture: true, signal: cleanup.signal },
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
      signal: cleanup.signal,
    });
  }
  window.neosDuelAgent = Object.freeze({
    attach(mode: Permission) {
      if (
        session !== grant ||
        mode !== permission ||
        agentStatus.attached ||
        !valid()
      )
        return null;
      agentStatus.attached = true;
      return grant.api;
    },
  });
  grant.publish();
}
