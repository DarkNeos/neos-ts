import { subscribeKey } from "valtio/utils";

import { CookieKeys, getCookie } from "@/api/cookies";
import { generateDeck } from "@/api/mdproDeck";
import i18next from "@/infra/i18n";

import { accountStore, type User } from "./accountStore";
import {
  acknowledgeLocalDeck,
  changeCloudLink,
  deckStore,
  pendingLocalDecks,
} from "./deckStore";
import { LocalDeckSync } from "./localDeckSync";
import { personalCloudDeckStore } from "./personalCloudDeckStore";

const preferenceKey = "neos.auto-sync-local-decks";

let tabPreference: boolean | undefined;

function enabled() {
  if (tabPreference !== undefined) return tabPreference;
  try {
    return localStorage.getItem(preferenceKey) !== "false";
  } catch {
    return true;
  }
}

export const localDeckSync = new LocalDeckSync({
  account: () => {
    const user = accountStore.user;
    if (!user || !enabled() || !personalCloudDeckStore.matches(user)) return;
    // Signing out or switching accounts in another tab does not update this tab's store.
    try {
      const signedIn = getCookie<User>(CookieKeys.USER);
      if (signedIn && personalCloudDeckStore.matches(signedIn)) return user;
    } catch {
      // Without a readable login cookie we cannot confirm the current account.
    }
  },
  pending: pendingLocalDecks,
  changeLink: changeCloudLink,
  acknowledge: acknowledgeLocalDeck,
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
  prepare: (deck, link, current, fresh) =>
    personalCloudDeckStore.prepareLocalSync(deck, link, current, fresh),
  exclusive: async (run) =>
    navigator.locks ? navigator.locks.request(preferenceKey, run) : run(),
});

localDeckSync.state.enabled = enabled();

export function setLocalDeckSync(value: boolean) {
  try {
    localStorage.setItem(preferenceKey, String(value));
    tabPreference = undefined;
  } catch {
    // The switch still controls this tab when browser storage is disabled.
    tabPreference = value;
  }
  void localDeckSync.reset(value);
}

window.addEventListener("storage", (event) => {
  if (event.key === preferenceKey || event.key === null) {
    tabPreference = undefined;
    void localDeckSync.reset(enabled());
  }
});

subscribeKey(deckStore, "savedRevision", () => void localDeckSync.request());
