import { useEffect, useSyncExternalStore } from "react";
import { useSnapshot } from "valtio";

import { fetchCard, getCardImgUrl } from "@/api/cards";
import { getUIContainer } from "@/container/compat";
import { getCardResourceLocale } from "@/infra/language";
import {
  type IDeck,
  replayStore,
  RoomStage,
  roomStore,
  trainingStore,
} from "@/stores";
import { connectionStore } from "@/stores/connectionStore";
import { deckLibraryStore } from "@/stores/deckLibraryStore";

import { preloadDeckImages } from "./preloadDeckImages";

const network = (
  navigator as Navigator & {
    connection?: EventTarget & { saveData?: boolean };
  }
).connection;

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  network?.addEventListener?.("change", listener);
  return () => {
    window.removeEventListener("storage", listener);
    network?.removeEventListener?.("change", listener);
  };
}

function preloadLocale() {
  return network?.saveData ? undefined : getCardResourceLocale();
}

function imageUrl(code: number) {
  return fetchCard(code).data.type === undefined
    ? undefined
    : getCardImgUrl(code);
}

export function useDeckImagePreload(
  deck: IDeck | undefined,
  seat: number | undefined,
) {
  const container = getUIContainer();
  const { phase } = useSnapshot(connectionStore);
  const { isReplay } = useSnapshot(replayStore);
  const locale = useSyncExternalStore(subscribe, preloadLocale);

  useEffect(() => {
    if (
      !deck ||
      seat === undefined ||
      !locale ||
      phase !== "connected" ||
      isReplay
    )
      return;
    const selection = deckLibraryStore.selectedDeck;
    if (!selection) return;
    // Image callbacks can run before React cleans up a replaced room.
    const isCurrent = () =>
      location.pathname === "/waitroom" &&
      getUIContainer() === container &&
      !container.conn.isClosed() &&
      connectionStore.phase === "connected" &&
      roomStore.joined &&
      roomStore.localSeat === seat &&
      !!roomStore.players[seat] &&
      roomStore.stage !== RoomStage.DUEL_START &&
      !trainingStore.session &&
      !replayStore.isReplay &&
      !deckLibraryStore.selectingId &&
      deckLibraryStore.selectedDeck === selection &&
      preloadLocale() === locale;

    const stop = preloadDeckImages(selection, imageUrl, isCurrent);
    // The board may need either image immediately. Let the browser share it.
    return () => stop(roomStore.stage === RoomStage.DUEL_START);
  }, [container, deck, seat, phase, isReplay, locale]);
}
