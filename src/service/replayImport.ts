import { fetchCard, getCardStr } from "@/api/cards";
import {
  prepareReplayTimeline,
  type ReplayChainSources,
  type ReplayPlaybackInput,
  type ReplayShuffleUpdates,
} from "@/api/ocgcore/replay";
import {
  extractReplayDecks,
  type ReplayDeck,
  upgradeReplayDecks,
} from "@/api/ocgcore/replayDecks";
import {
  replayDecksHavePossibleReleasedCard,
  resolveReplayDecks,
} from "@/api/ocgcore/replayReleasedCards";
import { isYrp } from "@/api/ocgcore/yrp";
import {
  getReleasedCardCodeMap,
  loadReleasedCardCodes,
  resolveReleasedCardCodeFromMap,
} from "@/api/releasedCardCode";
import { fetchStrings, Region } from "@/api/strings";
import i18next from "@/infra/i18n";
import { hasReleasedCard, isCardDatabaseReady } from "@/middleware/sqlite";
import {
  type ReplayImportAdapter,
  ReplayImportSession,
} from "@/stores/replayImportSession";
import { replayStore } from "@/stores/replayStore";
import { initializeApp } from "@/ui/Layout/utils";
import { connectSrvpro } from "@/ui/Match/util";

const adapter: ReplayImportAdapter<ReplayDeck, ReplayPlaybackInput> = {
  async prepare(data, mode, options) {
    let decks: ReplayDeck[] = [];
    let deckError = "";
    let chainSources: ReplayChainSources | undefined;
    let shuffleUpdates: ReplayShuffleUpdates | undefined;
    if (mode === "play") {
      options.onProgress?.(i18next.t("ReplayModal:PreparingCards"));
      await initializeApp();
      options.signal?.throwIfAborted();
    }
    if (mode === "play" && isYrp(data)) {
      const { renderLocalReplay } = await import("@/api/ocgcore/localReplay");
      const result = await renderLocalReplay(data, options);
      if (!result.replay)
        throw new Error(i18next.t("ReplayModal:NoPlaybackData"));
      data = result.replay;
      chainSources = result.chainSources;
      shuffleUpdates = result.shuffleUpdates;
      decks = result.decks;
    } else {
      try {
        decks = await extractReplayDecks(data, options.signal);
        if (
          mode === "extract" &&
          replayDecksHavePossibleReleasedCard(decks) &&
          !isCardDatabaseReady()
        ) {
          await initializeApp().catch(() => undefined);
          options.signal?.throwIfAborted();
          decks = await upgradeReplayDecks(decks, options.signal);
        }
      } catch (error) {
        options.signal?.throwIfAborted();
        deckError =
          error instanceof Error
            ? error.message
            : i18next.t("ReplayModal:DeckExtractionFailed");
      }
    }
    options.signal?.throwIfAborted();
    if (mode === "extract") return { decks, deckError };
    const replay = prepareReplayTimeline(
      data,
      {
        hasCard: hasReleasedCard,
        hasSystemString: (id) => fetchStrings(Region.System, id) !== "?",
        hasDescription: (word) =>
          Boolean(getCardStr(fetchCard(word >>> 4), word & 0xf)),
      },
      chainSources,
      shuffleUpdates,
    );
    if (!replay.names.includes("start"))
      throw new Error(i18next.t("ReplayModal:MissingDuelStart"));
    if (
      replay.hasPossibleReleasedCard ||
      replayDecksHavePossibleReleasedCard(decks)
    ) {
      await loadReleasedCardCodes();
      options.signal?.throwIfAborted();
    }
    const changes = getReleasedCardCodeMap();
    const resolveCode = (code: number) =>
      resolveReleasedCardCodeFromMap(code, changes, hasReleasedCard);
    return {
      decks: resolveReplayDecks(decks, resolveCode),
      deckError,
      replay: { ...replay, resolveCode },
    };
  },
  publishDecks({ decks, deckError }) {
    replayStore.decks = decks;
    replayStore.deckError = deckError;
  },
  startPlayback(data, signal) {
    replayStore.beginReplay();
    return connectSrvpro({
      ip: "",
      player: "",
      passWd: "",
      source: "replay",
      replayData: data,
      signal,
    });
  },
};

export const createReplayImport = () => new ReplayImportSession(adapter);
export const replayImport = createReplayImport();
