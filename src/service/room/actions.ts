import {
  sendHandResult,
  sendHsNotReady,
  sendHsReady,
  sendHsStart,
  sendTpResult,
  sendUpdateDeck,
  ygopro,
} from "@/api";
import type { Container } from "@/container";
import { isCurrent } from "@/container/compat";
import { type IDeck, RoomStage } from "@/stores";

import { waitingDeckAction, waitingDeckKey } from "./deckSync";

// Keep the last successful upload through a round trip to the editor.
// Every input path must compare against the same seat and three deck zones.
const uploadedDecks = new WeakMap<Container, string>();

const State = ygopro.StocHsPlayerChange.State;
export type RoomAction = "ready" | "start" | "chooseHand" | "chooseTurn";
export type Receipt = "submitted" | "rejected" | "unknown";

// A successful send consumes the local request, even before server acknowledgement.
const sent = new WeakMap<Container, Set<RoomAction>>();
export function acknowledgeRoom(
  container: Container,
  pos?: number,
  ready = false,
) {
  const room = container.context.roomStore;
  if (!ready) sent.get(container)?.delete("start");
  if (pos === undefined || pos === room.localSeat) {
    sent.get(container)?.delete("ready");
    if (!ready) room.cancellingReady = false;
  }
}
export function roomActions(
  container: Container,
  deck?: IDeck,
  selecting = () => false,
) {
  const { roomStore: room, sideStore } = container.context;
  const { conn } = container;
  const seat = room.localSeat;
  const me = seat !== undefined ? room.players[seat] : undefined;
  const generation = room.choiceGeneration;
  const stage = room.stage;
  const submitted = sent.get(container) ?? new Set<RoomAction>();
  sent.set(container, submitted);
  function live() {
    return (
      isCurrent(container) &&
      !conn.isClosed() &&
      !conn.cancelled &&
      !room.pairLocked &&
      room.joined &&
      seat !== undefined &&
      seat === room.localSeat &&
      !!me &&
      me === room.players[seat] &&
      generation === room.choiceGeneration &&
      stage === room.stage
    );
  }
  function deckAction() {
    if (seat === undefined || !deck) return "idle";
    return waitingDeckAction({
      uploaded: uploadedDecks.get(container),
      current: waitingDeckKey(seat, deck),
      ready: me?.state === State.READY,
      notReady: me?.state === State.NO_READY,
    });
  }
  function available(action: RoomAction) {
    if (!live() || submitted.has(action)) return false;
    switch (action) {
      case "ready":
        return (
          stage === RoomStage.WAITING &&
          me?.state === State.NO_READY &&
          !selecting() &&
          !!deck
        );
      case "start":
        return (
          stage === RoomStage.WAITING &&
          !room.cancellingReady &&
          deckAction() !== "cancel-ready" &&
          room.isHost &&
          !selecting() &&
          Array.from(
            { length: room.mode === 2 ? 4 : 2 },
            (_, i) => room.players[i],
          ).every((p) => p?.state === State.READY) &&
          room.players.every((p) => !p || p.state === State.READY)
        );
      case "chooseHand":
        return stage === RoomStage.HAND_SELECTING;
      case "chooseTurn":
        return stage === RoomStage.TP_SELECTING;
    }
  }
  function upload(deck: IDeck) {
    if (
      !live() ||
      seat === undefined ||
      stage !== RoomStage.WAITING ||
      !sendUpdateDeck(conn, deck)
    )
      return false;
    uploadedDecks.set(container, waitingDeckKey(seat, deck));
    sideStore.setSideDeck(deck);
    return true;
  }
  function unready() {
    if (!live() || stage !== RoomStage.WAITING || room.cancellingReady) return;
    // A deck change must exclude Start before NO_READY comes back.
    room.cancellingReady = me?.state === State.READY;
    if (!sendHsNotReady(conn)) room.cancellingReady = false;
  }
  function submit(action: RoomAction, value?: string): Receipt {
    if (!available(action)) return "rejected";
    if (
      action === "chooseHand" &&
      !["rock", "scissors", "paper"].includes(value ?? "")
    )
      return "rejected";
    if (action === "chooseTurn" && value !== "first" && value !== "second")
      return "rejected";
    submitted.add(action);
    try {
      if (action === "ready") {
        if (upload(deck!)) return sendHsReady(conn) ? "submitted" : "unknown";
      } else if (action === "start") {
        if (sendHsStart(conn)) return "submitted";
      } else {
        const hand = action === "chooseHand";
        if (
          hand
            ? sendHandResult(conn, value!)
            : sendTpResult(conn, value === "first")
        ) {
          if (live())
            room.stage = hand ? RoomStage.HAND_SELECTED : RoomStage.TP_SELECTED;
          return "submitted";
        }
      }
      submitted.delete(action);
      return "rejected";
    } catch {
      return "unknown";
    } finally {
      if (action === "chooseHand" || action === "chooseTurn")
        submitted.delete(action);
    }
  }
  return { container, deck, available, submit, upload, unready, deckAction };
}
export type RoomControls = ReturnType<typeof roomActions>;
