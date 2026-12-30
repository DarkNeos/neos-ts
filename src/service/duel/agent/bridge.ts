import { proxy, subscribe } from "valtio";

import type { Container } from "@/container";
import {
  currentUIContainer,
  getUIContainer,
  hasUIConnection,
  isCurrent,
} from "@/container/compat";
import { allowsAgent } from "@/container/sessionSource";
import { receivedDuelEnd, receivedWinner } from "@/middleware/socket";
import { ChainSetting, replayStore, RoomStage } from "@/stores";
import { connectionStore } from "@/stores/connectionStore";
import type { DialogKind, DuelAction } from "@/stores/duelAction";
import { type DuelScope, uiScope } from "@/stores/duelDialogs";
import { getField } from "@/stores/fieldCards";

import { captureRequest } from "../request";
import { revealText } from "./dialogs";
import { clearMascot, withMascot } from "./mascot";
import { createProjection } from "./projection";
import {
  type Choice,
  createSession,
  type DuelAgent,
  type Permission,
  type StopReason,
} from "./session";

interface DuelBridge extends Omit<DuelAgent, "stopped"> {
  attach(mode: Permission): DuelAgent | null;
  declarations(
    requestId: number,
    query: string | number,
    page?: number,
  ): ReturnType<DuelAgent["observe"]>;
}

declare global {
  interface Window {
    neosDuelAgent?: DuelBridge;
  }
}

export function supportsAgent() {
  return (
    /Chrome\//.test(navigator.userAgent) &&
    !/Mobile|Android/.test(navigator.userAgent)
  );
}

// Randomize the starting request number across documents.
const seed = crypto.getRandomValues(new Uint32Array(2));
let serial = (seed[0] % 65536) * 2 ** 32 + seed[1];
export interface Dialog {
  kind: DialogKind;
  current(): boolean;
  question(): string;
  choices(): Choice[];
  result: Promise<unknown>;
  search?(query: string | number, page: number): Choice[];
}
export interface Offer {
  readonly container: Container;
  (dialog: Dialog): void;
  current(): boolean;
}

// No guest handle is installed on window or subscribed to UI takeover.
function createBridge(
  scope: DuelScope,
  guest?: Container,
  authorized: () => boolean = () => false,
) {
  const duelPrompts = new EventTarget();

  const agentStatus = proxy({
    grantId: 0,
    permission: null as Permission | null,
  });
  function expectDuel(container: Container) {
    const override = { setting: ChainSetting.CHAIN_AVAILABLE };
    container.context.chainOverride = override;
    return () => {
      if (container.context.chainOverride === override)
        container.context.chainOverride = undefined;
    };
  }
  type Kind = DuelAction["kind"];

  let outcome: { generation: number; winner: number } | undefined;
  function duelResult() {
    const container = currentUIContainer();
    if (
      location.pathname !== "/duel" ||
      !container ||
      !allowsAgent(container.source) ||
      replayStore.isReplay
    )
      return null;
    const winner =
      outcome?.generation === connectionStore.generation
        ? outcome.winner
        : receivedWinner(container.conn);
    if (winner === undefined) return null;
    return winner === 2
      ? "draw"
      : container.context.matStore.isMe(winner)
      ? "win"
      : "loss";
  }
  // A short reveal is an animation, not a server question. Carry only
  // explicitly shown identities into this seat's next actionable request.
  let shown: { owner: Container; codes: number[] } | undefined;
  function rememberReveal(owner: Container, codes: number[]) {
    if (!eligible(owner)) return;
    if (shown?.owner !== owner) shown = { owner, codes: [] };
    shown.codes = shown.codes.concat(codes).slice(-60);
  }
  let pending:
    | {
        container: Container;
        kind: Kind;
        dialog?: Dialog;
        reveal?: string;
        id: number;
        valid: () => boolean;
        current: () => boolean;
        unsubscribe: () => void;
      }
    | undefined;
  let session: ReturnType<typeof createSession> | undefined;

  function eligible(container: Container) {
    const { matStore: mat, roomStore: room } = container.context;
    if (guest)
      return (
        guest === container &&
        authorized() &&
        isCurrent(container) &&
        container.source === "harness-opponent" &&
        room.confirmedSingleSeat === 1 &&
        !room.isHost &&
        room.stage === RoomStage.DUEL_START &&
        !mat.duelEnd &&
        [1, 2].includes(mat.selfType) &&
        !receivedDuelEnd(container.conn) &&
        navigator.onLine &&
        !container.conn.cancelled &&
        container.conn.ws.readyState === WebSocket.OPEN
      );
    return (
      allowsAgent(container.source) &&
      supportsAgent() &&
      location.pathname === "/duel" &&
      !location.search &&
      !location.hash &&
      hasUIConnection() &&
      getUIContainer() === container &&
      !receivedDuelEnd(container.conn) &&
      connectionStore.phase === "connected" &&
      // Match sendSocketData before a choice can consume its prompt. The
      // browser flag can change before the offline event updates the store.
      navigator.onLine &&
      !connectionStore.offline &&
      !container.conn.cancelled &&
      container.conn.ws.readyState === WebSocket.OPEN &&
      !replayStore.isReplay &&
      room.confirmedSingleSeat !== undefined &&
      room.stage === RoomStage.DUEL_START &&
      !mat.duelEnd &&
      [1, 2].includes(mat.selfType)
    );
  }

  function stopAgent(reason: StopReason = "stopped") {
    if (reason === "stopped" && offered) refreshOffer();
    else session?.stop(reason);
  }

  let offered: AbortController | undefined;

  function retireOffer() {
    offered?.abort();
    offered = undefined;
    if (!guest) delete window.neosDuelAgent;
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

  scope.register(() => {
    shown = undefined;
    clearPending();
    const ui = guest ?? currentUIContainer();
    const finished = ui && receivedDuelEnd(ui.conn);
    stopAgent(finished ? "finished" : "changed");
    if (finished) duelPrompts.dispatchEvent(new Event("finish"));
  });

  /** Retire stale answers before presentation awaits. Only a different game
   * or session ends control. The turn owner can differ from the respondent. */
  function beforeAgentMessage(
    container: Container,
    kind: string,
    winner?: number,
  ) {
    if (!isCurrent(container)) return;
    clearPending();
    if (["start", "reload_field", "tag_swap", "win"].includes(kind))
      shown = undefined;
    if (kind === "win") {
      if (eligible(container) && winner !== undefined)
        outcome = { generation: connectionStore.generation, winner };
      stopAgent("finished");
      duelPrompts.dispatchEvent(new Event("finish"));
    }
    if (["start", "reload_field", "tag_swap"].includes(kind)) {
      outcome = undefined;
      stopAgent("changed");
    }
  }

  // Capture the connection and message BEFORE any asynchronous card lookup.
  function publishAgentPrompt(
    container: Container,
    kind: Kind,
    player?: number,
    dialog?: Dialog,
  ) {
    if (!isCurrent(container)) return;
    const {
      matStore: mat,
      placeStore: places,
      roomStore: room,
    } = container.context;
    clearPending();
    if (!eligible(container) || (player !== undefined && !mat.isMe(player)))
      return;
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
      (guest !== undefined || connectionStore.generation === generation);
    const fieldInteraction = getField(container);
    const command = mat.phase.command;
    const responses = places.selectPlaceResponses;
    const ownsPrompt = () =>
      valid() &&
      (dialog
        ? dialog.current()
        : kind === "place"
        ? responses === places.selectPlaceResponses
        : !fieldInteraction.active &&
          command?.type === kind &&
          command === mat.phase.command);
    const invalidate = () => {
      if (!ownsPrompt()) clearPending();
    };
    const subscriptions = [
      room,
      mat,
      fieldInteraction,
      ...(guest ? [] : [connectionStore, replayStore]),
    ].map((store) => subscribe(store, invalidate, true));
    if (kind === "place")
      subscriptions.push(subscribe(places, invalidate, true));
    const reveal =
      shown?.owner === container ? revealText(shown.codes) : undefined;
    shown = undefined;
    pending = {
      container,
      reveal,
      dialog,
      kind,
      id: ++serial,
      valid,
      current: ownsPrompt,
      unsubscribe: () => {
        for (const remove of subscriptions) remove();
      },
    };
    if (dialog) {
      const retire = () => {
        if (pending?.dialog === dialog) clearPending();
      };
      void dialog.result.then(retire, retire);
    }
    if (session) session.publish();
    else exposeBridge();
  }

  // Only explicit attachments require a retained CDP handle.
  function exposeBridge() {
    // Release can re-enter here after all choices disappear.
    if (guest || !pending?.current()) return;
    const { container, id, kind } = pending;
    if (
      !pending.dialog &&
      !createProjection(container)(id, kind).choices.length
    )
      return;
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
      declarations(requestId, query, page = 0) {
        if (window.neosDuelAgent !== bridge) return null;
        return declarations(direct, requestId, query, page);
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

  function declarations(
    direct: DuelAgent | null,
    requestId: number,
    query: string | number,
    page = 0,
  ) {
    if (
      !direct ||
      pending?.id !== requestId ||
      !pending.current() ||
      !pending.dialog?.search ||
      !Number.isSafeInteger(page) ||
      page < 0 ||
      !(typeof query === "string" || typeof query === "number")
    )
      return null;
    const found = pending.dialog.search(query, page);
    if (!found.length) return null;
    pending.dialog.choices = () => found;
    pending.id = ++serial;
    return direct.observe();
  }
  function startSession(permission: Permission): DuelAgent | null {
    if (session) return null;
    const container = guest ?? pending?.container;
    if (!container || !eligible(container) || (!guest && !pending?.current()))
      return null;
    const perspective = container.context.matStore.selfType;
    const valid = guest
      ? () =>
          eligible(container) &&
          container.context.matStore.selfType === perspective
      : pending!.valid;
    const { matStore: mat, roomStore: room } = container.context;
    const cleanup = new AbortController();
    if (!guest && permission === "play")
      cleanup.signal.addEventListener("abort", expectDuel(container), {
        once: true,
      });
    const project = createProjection(container, cleanup.signal);
    // Reattaching to an unanswered prompt must not revive a previous answer.
    if (pending) pending.id = ++serial;
    const subscriptions: (() => void)[] = [];
    const grant = createSession(
      permission,
      () => {
        if (!valid()) return;
        if (!pending) return project(0, "waiting");
        if (pending.container !== container || !pending.current()) return;
        const current = pending;
        const view = project(current.id, current.kind);
        if (current.dialog) {
          view.question = current.dialog.question();
          view.choices = current.dialog
            .choices()
            .map((choice) => ({ ...choice }));
        }
        if (current.reveal)
          view.question = [current.reveal, view.question]
            .filter(Boolean)
            .join(" · ");
        for (const choice of view.choices) {
          const send = choice.submit;
          choice.submit = (initiator, model) => {
            if (pending !== current || !current.current()) return false;
            if (!choice.local) clearPending();
            const ok = guest
              ? send(initiator)
              : withMascot(model, cleanup.signal, () => send(initiator));
            if (
              ok &&
              choice.local &&
              pending === current &&
              current.current()
            ) {
              current.id = ++serial;
              session?.publish();
            }
            return ok;
          };
        }
        return view;
      },
      () => {
        cleanup.abort();
        if (!guest) clearMascot();
        for (const remove of subscriptions) remove();
        retireOffer();
        session = undefined;
        agentStatus.permission = null;
        if (pending?.current()) exposeBridge();
      },
    );
    offered?.abort();
    offered = undefined;
    session = grant;
    agentStatus.grantId = pending?.id ?? 0;
    agentStatus.permission = permission;
    const cancel = () =>
      grant.stop(receivedDuelEnd(container.conn) ? "finished" : "changed");
    for (const store of [
      room,
      mat,
      getField(container),
      ...(guest ? [] : [connectionStore, replayStore]),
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
    if (!guest) onPlayerInput(cleanup.signal, cancel);
    grant.publish();
    return session === grant ? grant.api : null;
  }

  return {
    agentStatus,
    duelPrompts,
    expectDuel,
    duelResult,
    stopAgent,
    beforeAgentMessage,
    rememberReveal,
    publishAgentPrompt,
    startSession,
    declarations,
  };
}
const ui = createBridge(uiScope);
export const { agentStatus, duelPrompts, expectDuel, duelResult, stopAgent } =
  ui;
const guests = new WeakMap<Container, ReturnType<typeof createBridge>>();
export function bindOpponent(container: Container, authorized: () => boolean) {
  const bridge = createBridge(container.context.scope, container, authorized);
  guests.set(container, bridge);
  return {
    start: () => bridge.startSession("play"),
    declarations: bridge.declarations,
    stop() {
      bridge.stopAgent("changed");
      guests.delete(container);
    },
  };
}
function bridgeFor(container: Container) {
  return container.context.headless ? guests.get(container) : ui;
}
export function beforeAgentMessage(
  ...args: Parameters<typeof ui.beforeAgentMessage>
) {
  bridgeFor(args[0])?.beforeAgentMessage(...args);
}
export function publishAgentPrompt(
  ...args: Parameters<typeof ui.publishAgentPrompt>
) {
  bridgeFor(args[0])?.publishAgentPrompt(...args);
}
export function rememberReveal(container: Container, codes: number[]) {
  bridgeFor(container)?.rememberReveal(container, codes);
}
export function offerFor(container: Container, player?: number): Offer {
  const current = captureRequest(container);
  return Object.assign(
    (dialog: Dialog) => {
      if (current()) publishAgentPrompt(container, dialog.kind, player, dialog);
    },
    { current, container },
  );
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
