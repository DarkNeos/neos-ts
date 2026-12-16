import { useConfig } from "@/config";
import { aiBots, getAIPassword } from "@/config/aiBots";
import { hasUIConnection } from "@/container/compat";
import {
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
} from "@/stores";
import { connectionStore } from "@/stores/connectionStore";
import { initializeApp } from "@/ui/Layout/utils";
import { connectSrvpro } from "@/ui/Match/util";
import { defaultTrainingOptions, startTraining } from "@/ui/Training/util";

import {
  canSelect,
  findCards,
  localDeck,
  parseDeck,
  selectedLocal,
  selectLocal,
} from "./decks";
import { openRoomSession } from "./room";

interface RoomOptions {
  deckName: string;
  mode: "practice" | "ai" | "training";
  bot?: string;
  first?: boolean;
}

declare global {
  interface Window {
    neosAgent?: ReturnType<typeof createAgent>;
  }
}

function lobbyPath() {
  return location.pathname.replace(/\/$/, "") || "/";
}

function inLobby() {
  return (
    supportsAgent() &&
    ["/", "/build", "/match"].includes(lobbyPath()) &&
    !location.search &&
    !location.hash &&
    !hasUIConnection() &&
    ["idle", "disconnected", "error"].includes(connectionStore.phase)
  );
}

export function createAgent(
  navigate: () => Promise<void>,
  routeReady: () => boolean,
) {
  const lobby = () => routeReady() && inLobby();
  let busy = false;
  let room: ReturnType<typeof openRoomSession> | undefined;
  let pending: AbortController | undefined;
  function stop() {
    pending?.abort();
    room?.stop();
    stopAgent();
  }

  async function edit<T>(fn: (signal: AbortSignal) => Promise<T>) {
    if (busy || !lobby()) return null;
    busy = true;
    const url = location.href;
    const controller = new AbortController();
    pending = controller;
    const { signal } = controller;
    const player = accountStore.user;
    onPlayerInput(signal, () => controller.abort());
    try {
      await initializeApp();
      if (
        signal.aborted ||
        player !== accountStore.user ||
        location.href !== url ||
        !lobby() ||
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

  return Object.freeze({
    help: () => [
      "Keep this tab. Await promises. Stop on null, rejection, uncertain sends or manual input. Never resend.",
      "Wait for window.neosAgent.status().canEdit. Optional: listDecks(), getDeck(name), searchCards(text or code). Numbers and digit strings match exact codes. [] means no matches.",
      "Skip search for known codes. Await buildDeck({deckName, main, extra, side}) with numeric codes to create and select a local deck, or selectDeck(name). No overwrites.",
      "Await joinRoom({deckName, mode}) for roomId. practice: fixed AI, no shuffle or deck checks. ai: optional bot from listBots()[i].deck. training: auto-prepare, first defaults to true.",
      "Await waitForAction(roomId) after joining and each submission. Use its requestId once with ready(id), start(id), chooseHand(id, 'rock'|'scissors'|'paper') or chooseTurn(id, 'first'|'second').",
      "On duel or in a supported Main Phase call window.neosDuelAgent.observe(). Pick from actions. On that API call synchronous act({requestId, revision, actionId}). Only after submitted await waitForDecision(previousRequestId). stop() releases control.",
    ],
    status: () => ({
      page: location.pathname,
      loaded: routeReady() && initStore.ready,
      deckName: selectedLocal()?.deckName ?? null,
      connection: connectionStore.phase,
      canEdit: initStore.ready && lobby() && canSelect() && !busy,
      duel: !!window.neosDuelAgent,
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
      return edit(async (signal) => {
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
    selectDeck: (name: string) => edit(() => selectLocal(name)),
    listBots: () =>
      aiBots.map(({ deck, name, label }) => ({ deck, name, label })),
    joinRoom(options: RoomOptions) {
      return edit(async (signal) => {
        const { mode, deckName, bot, first = true } = structuredClone(options);
        const deck = selectedLocal();
        if (
          !deck ||
          deckName !== deck.deckName ||
          !deck.main.length ||
          !["ai", "practice", "training"].includes(mode) ||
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
        if (!joined || signal.aborted || !roomStore.requestedAI) return null;
        room = openRoomSession(deck, signal, () => {
          if (room?.signal === signal) {
            room = undefined;
            if (pending?.signal === signal) pending.abort();
          }
        });
        const { roomId } = room;
        // Match already navigates on JOIN_GAME.
        if (!matchPage) await navigate();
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
