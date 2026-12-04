import i18next from "i18next";

import { parseYrp3dRecords } from "@/api/ocgcore/replay";
import { extractReplayDecks, type ReplayDeck } from "@/api/ocgcore/replayDecks";
import { isYrp } from "@/api/ocgcore/yrp";
import { ReplayImportSession } from "@/stores/replayImportSession";
import { replayStore } from "@/stores/replayStore";
import { initializeApp } from "@/ui/Layout/utils";
import { connectSrvpro } from "@/ui/Match/util";

export const replayImport = new ReplayImportSession<ReplayDeck>({
  async prepare(data, mode, options) {
    let decks: ReplayDeck[] = [];
    let deckError = "";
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
      decks = result.decks;
    } else {
      try {
        decks = await extractReplayDecks(data, options.signal);
      } catch (error) {
        options.signal?.throwIfAborted();
        deckError =
          error instanceof Error
            ? error.message
            : i18next.t("ReplayModal:DeckExtractionFailed");
      }
    }
    options.signal?.throwIfAborted();
    if (
      mode === "play" &&
      !parseYrp3dRecords(data).some((record) => record.func === 4)
    )
      throw new Error(i18next.t("ReplayModal:MissingDuelStart"));
    return { decks, deckError, replay: mode === "play" ? data : undefined };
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
      replay: true,
      replayData: data,
      signal,
    });
  },
});
