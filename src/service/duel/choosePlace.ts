import { sendSelectPlaceResponse, ygopro } from "@/api";
import type { Container } from "@/container";
import type { PlaceInteractivity } from "@/stores";
import {
  type DuelActionInitiator,
  notifyDuelAction,
} from "@/stores/duelAction";

/** The board and external controller commit through the same selection. */
export function choosePlace(
  container: Container,
  choice: PlaceInteractivity,
  initiator: DuelActionInitiator = "human",
) {
  if (!choice || container.conn.cancelled || container.conn.isClosed())
    return false;
  const { context } = container;
  const { placeStore, cardStore } = context;
  const current = placeStore.of(context, choice.response)?.interactivity;
  if (!current) return false;
  const responses = placeStore.selectPlaceResponses;
  const previous = responses.length;
  placeStore.pushPlaceResponse(current.response);
  if (responses.length === previous) return false;
  if (
    placeStore.selectPlaceResponses.length < placeStore.selectPlaceRequiredCount
  ) {
    notifyDuelAction("place", initiator, "edit");
    return true;
  }
  let sent = false;
  try {
    sent = sendSelectPlaceResponse(container.conn, responses);
    if (!sent) return false;
  } finally {
    if (!sent) responses.pop();
  }
  cardStore.inner.forEach((card) => (card.idleInteractivities = []));
  placeStore.clearAllInteractivity();
  placeStore.startPlaceSelection(1);
  notifyDuelAction("place", initiator);
  return true;
}

export function cancelPlace(
  container: Container,
  initiator: DuelActionInitiator = "human",
) {
  const { placeStore } = container.context;
  const controller = placeStore.cancelPlacePlayer;
  if (
    controller === null ||
    !sendSelectPlaceResponse(container.conn, {
      controller,
      zone: ygopro.CardZone.EMPTY,
      sequence: 0,
    })
  )
    return false;
  placeStore.clearAllInteractivity();
  placeStore.startPlaceSelection(1);
  notifyDuelAction("place", initiator);
  return true;
}
