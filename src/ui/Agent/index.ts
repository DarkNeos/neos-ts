import { type createBrowserRouter, matchRoutes } from "react-router-dom";

import { useConfig } from "@/config";
import { aiBots, getAIPassword } from "@/config/aiBots";
import { currentUIContainer, hasUIConnection } from "@/container/compat";
import { type AgentMode, allowsAgent } from "@/container/sessionSource";
import {
  duelResult,
  onPlayerInput,
  stopAgent,
  supportsAgent,
} from "@/service/duel/agent/bridge";
import {
  accountStore,
  deckStore,
  type IDeck,
  initStore,
  resetUniverse,
  roomStore,
  trainingStore,
} from "@/stores";
import { connectionStore } from "@/stores/connectionStore";
import { deckDraftStore } from "@/stores/deckDraftStore";
import { initializeApp } from "@/ui/Layout/utils";
import { connectSrvpro, disconnectSession } from "@/ui/Match/util";
import { defaultTrainingOptions, startTraining } from "@/ui/Training/util";

import {
  canSelect,
  findCards,
  localDeck,
  parseDeck,
  selectedLocal,
  selectLocal,
} from "./decks";
import prompt from "./guide.md?raw";
import {
  configureOpponent,
  leaveOpponent,
  opponent,
  opponentBusy,
} from "./opponent";
import { openRoomSession } from "./room";

interface RoomOptions {
  deckName: string;
  mode: AgentMode;
  bot?: string;
  first?: boolean;
}

declare global {
  interface Window {
    neosAgent?: ReturnType<typeof createAgent>;
  }
}

function lobbyPath(path = location.pathname) {
  return path.replace(/\/$/, "") || "/";
}

const routes = ["/", "/build", "/match", "/for-agent"];

function idlePage() {
  return (
    supportsAgent() &&
    routes.includes(lobbyPath()) &&
    !location.search &&
    !location.hash &&
    !hasUIConnection() &&
    ["idle", "disconnected", "error"].includes(connectionStore.phase)
  );
}

export function createAgent(router: ReturnType<typeof createBrowserRouter>) {
  // Leaving a room via history also ends the connection. Stop alone never does.
  let path = router.state.location.pathname;
  router.subscribe(({ location: next }) => {
    if (
      opponentBusy() &&
      (next.search ||
        next.hash ||
        (!["/waitroom", "/duel"].includes(next.pathname) &&
          (lobbyPath(next.pathname) !== "/match" ||
            lobbyPath(path) !== "/match")))
    )
      leaveOpponent();
    if (path === next.pathname) return;
    path = next.pathname;
    if (!routes.includes(lobbyPath(path))) return;
    if (trainingStore.session || roomStore.deferDeckUpload) {
      disconnectSession();
      resetUniverse();
    }
    deckDraftStore.resume();
  });

  function routeReady() {
    const { initialized, navigation, errors, location: current } = router.state;
    return (
      initialized &&
      navigation.state === "idle" &&
      !errors &&
      current.pathname === location.pathname
    );
  }
  const idle = () => !opponentBusy() && routeReady() && idlePage();
  const lobby = () => idle() && lobbyPath() !== "/for-agent";
  let busy = false;
  let room: ReturnType<typeof openRoomSession> | undefined;
  let pending: AbortController | undefined;
  function stop() {
    pending?.abort();
    room?.stop();
    stopAgent();
  }

  async function run<T>(
    fn: (signal: AbortSignal) => Promise<T>,
    destination?: string,
  ) {
    const available = destination ? idle : lobby;
    if (busy || !available()) return null;
    busy = true;
    const url = location.href;
    const controller = new AbortController();
    pending = controller;
    const { signal } = controller;
    const player = accountStore.user;
    onPlayerInput(signal, () => controller.abort());
    try {
      // Recheck takeover after lazy loading, before navigation.
      if (destination)
        await matchRoutes(router.routes, destination)?.at(-1)?.route.lazy?.();
      if (!destination || destination === "/build") await initializeApp();
      if (
        signal.aborted ||
        player !== accountStore.user ||
        location.href !== url ||
        !available() ||
        !canSelect()
      )
        return null;
      const result = await fn(signal);
      return signal.aborted ? null : result;
    } catch {
      return null;
    } finally {
      if (!room || room.signal !== signal) controller.abort();
      busy = false;
    }
  }

  configureOpponent(
    () => !busy && !room && routeReady() && idlePage(),
    () => void router.navigate("/match", { replace: true }),
  );
  return Object.freeze({
    opponent,
    help: () => prompt.trim().split(/\n(?=## )/),
    listRoutes: () => [...routes],
    async navigate(path: string) {
      if (!routes.includes(path) || !canSelect()) return null;
      return run(async () => {
        if (location.pathname !== path) await router.navigate(path);
        return idle() && location.pathname === path ? path : null;
      }, path);
    },
    status: () => ({
      page: location.pathname,
      loaded: routeReady() && initStore.ready,
      deckName: opponentBusy() ? null : selectedLocal()?.deckName ?? null,
      connection: connectionStore.phase,
      canNavigate: idle() && canSelect() && !busy,
      canEdit: initStore.ready && lobby() && canSelect() && !busy,
      duel: !!window.neosDuelAgent,
      result: duelResult(),
    }),
    async listDecks() {
      if (!lobby()) return null;
      try {
        await initializeApp();
      } catch {
        return null;
      }
      return lobby() ? deckStore.decks.map((d) => d.deckName) : null;
    },
    getDeck: (name: string) => (lobby() ? localDeck(name) : null),
    searchCards: (query: string | number) =>
      lobby() && initStore.ready ? findCards(query) : [],
    buildDeck(input: IDeck) {
      return run(async (signal) => {
        const deck = parseDeck(input);
        if (
          !deck ||
          !lobby() ||
          signal.aborted ||
          !canSelect() ||
          !(await deckStore.add(deck))
        )
          return null;
        if (signal.aborted || !lobby()) return null;
        return selectLocal(deck.deckName);
      });
    },
    selectDeck: (name: string) => run(() => selectLocal(name)),
    listBots: () =>
      aiBots.map(({ deck, name, label }) => ({ deck, name, label })),
    joinRoom(options: RoomOptions) {
      return run(async (signal) => {
        const { mode, deckName, bot, first = true } = structuredClone(options);
        const deck = selectedLocal();
        if (
          !deck ||
          deckName !== deck.deckName ||
          !deck.main.length ||
          !allowsAgent(mode) ||
          typeof first !== "boolean" ||
          (bot !== undefined && mode !== "ai") ||
          signal.aborted ||
          !lobby() ||
          !canSelect()
        )
          return null;
        const matchPage = lobbyPath() === "/match";
        let joined;
        if (mode === "training") {
          joined = await startTraining(
            { ...defaultTrainingOptions, first, deck },
            signal,
          );
        } else {
          const server = useConfig().servers.find(
            (item) => item.name === "koishi",
          );
          const opponent = aiBots.find((item) => item.deck === bot);
          if (!server || (bot !== undefined && !opponent)) return null;
          resetUniverse();
          joined = await connectSrvpro({
            source: mode,
            ip: `${server.ip}:${server.port}`,
            player: accountStore.user?.username ?? "Guest",
            passWd:
              mode === "practice"
                ? "AI,SS,NS,NC#有栖川蓝子"
                : getAIPassword(opponent),
            singlePlayer: mode === "ai",
            deferDeckUpload: true,
            signal,
          });
        }
        if (!joined || signal.aborted || currentUIContainer()?.source !== mode)
          return null;
        room = openRoomSession(deck, signal, () => {
          if (room?.signal === signal) {
            room = undefined;
            if (pending?.signal === signal) pending.abort();
          }
        });
        const { roomId } = room;
        // Match already navigates on JOIN_GAME.
        if (!matchPage) await router.navigate("/waitroom");
        if (!room?.current()) return null;
        return roomId;
      });
    },
    waitForAction: (roomId: string) =>
      room && room.roomId === roomId ? room.wait() : Promise.resolve(null),
    ready: (id: string) => room?.submit("ready", id) ?? "rejected",
    start: (id: string) => room?.submit("start", id) ?? "rejected",
    chooseHand: (id: string, hand: string) =>
      room?.submit("chooseHand", id, hand) ?? "rejected",
    chooseTurn: (id: string, turn: string) =>
      room?.submit("chooseTurn", id, turn) ?? "rejected",
    stop,
  });
}
