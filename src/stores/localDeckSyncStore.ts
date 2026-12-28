import { subscribeKey } from "valtio/utils";

import { CookieKeys, getCookie } from "@/api/cookies";
import { generateDeck } from "@/api/mdproDeck";
import i18next from "@/infra/i18n";

import { accountStore, type User } from "./accountStore";
import {
  changeCloudLink,
  deckStore,
  finishLocalDeckSync,
  pendingLocalDecks,
} from "./deckStore";
import { LocalDeckSync } from "./localDeckSync";
import { personalCloudDeckStore } from "./personalCloudDeckStore";

const preferenceKey = "neos.auto-sync-local-decks";
const commitKey = "neos.local-decks.saved";

let tabPreference: boolean | "blocked" | undefined;

function enabled() {
  if (tabPreference === "blocked" || tabPreference === false) return false;
  try {
    const allowed = localStorage.getItem(preferenceKey) !== "false";
    tabPreference = undefined;
    if (!allowed) localDeckSync.state.enabled = false;
    return allowed;
  } catch {
    // A manual opt-in only stands in for storage while it is unreadable.
    if (tabPreference === true) return true;
    // Do not silently resume after a transient read error, even on a peer wakeup.
    tabPreference = "blocked";
    localDeckSync.state.enabled = false;
    return false;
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
  finish: finishLocalDeckSync,
  notifyPeers,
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
    // Some environments reject reads even when setItem succeeds.
    localStorage.getItem(preferenceKey);
    tabPreference = undefined;
  } catch {
    // The switch still controls this tab when browser storage is disabled.
    tabPreference = value;
  }
  void localDeckSync.reset(value);
}

window.addEventListener("storage", (event) => {
  if (event.key === commitKey && event.newValue === null)
    void localDeckSync.request();
  if (tabPreference === "blocked") return;
  if (event.key === preferenceKey || event.key === null) {
    tabPreference = undefined;
    void localDeckSync.reset(enabled());
  }
});

// A stale tab can commit locally while only another tab has the live session.
// Send a wakeup only. Each recipient re-reads its own session and IndexedDB.
let commits: BroadcastChannel | undefined;
try {
  commits = new BroadcastChannel(commitKey);
  commits.onmessage = () => void localDeckSync.request();
} catch {
  // Older or restricted browsers use the storage event instead.
}

function notifyPeers() {
  try {
    if (commits) return commits.postMessage(null);
    localStorage.setItem(commitKey, "1");
    localStorage.removeItem(commitKey);
  } catch {
    // This browser only supports the local wakeup.
  }
}

subscribeKey(deckStore, "savedRevision", () => {
  void localDeckSync.request();
  notifyPeers();
});
