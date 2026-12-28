import { subscribeKey } from "valtio/utils";

import { generateDeck } from "@/api/mdproDeck";
import i18next from "@/infra/i18n";

import { accountStore } from "./accountStore";
import { changeCloudLink, deckStore, pendingLocalDecks } from "./deckStore";
import { LocalDeckSync } from "./localDeckSync";
import { personalCloudDeckStore } from "./personalCloudDeckStore";

const preferenceKey = "neos.auto-sync-local-decks";

function enabled() {
  try {
    return localStorage.getItem(preferenceKey) !== "false";
  } catch {
    return true;
  }
}

export const localDeckSync = new LocalDeckSync({
  account: () => {
    const user = accountStore.user;
    return user && personalCloudDeckStore.matches(user) ? user : undefined;
  },
  pending: pendingLocalDecks,
  changeLink: changeCloudLink,
  async generate() {
    const result = await generateDeck();
    if (
      result.code !== 0 ||
      typeof result.data !== "string" ||
      !result.data.trim() ||
      personalCloudDeckStore.state.decks.some(
        (deck) => deck.deckId === result.data,
      )
    )
      throw new Error(i18next.t("Errors:MissingId"));
    return result.data;
  },
  save: (deck, link, current) =>
    personalCloudDeckStore.syncLocal(deck, link, current),
  exclusive: async (run) =>
    navigator.locks ? navigator.locks.request(preferenceKey, run) : run(),
});

localDeckSync.state.enabled = enabled();

export function setLocalDeckSync(value: boolean) {
  try {
    localStorage.setItem(preferenceKey, String(value));
  } catch {
    // The switch still controls this tab when browser storage is disabled.
  }
  void localDeckSync.reset(value);
}

window.addEventListener("storage", (event) => {
  if (event.key === preferenceKey || event.key === null)
    void localDeckSync.reset(enabled());
});

subscribeKey(deckStore, "savedRevision", () => void localDeckSync.request());
