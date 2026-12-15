import { sendSelectPlaceResponse, ygopro } from "@/api";
import type { Container } from "@/container";
import type { PlaceInteractivity } from "@/stores";

/** The board and external controller commit through the same selection. */
export function choosePlace(container: Container, choice: PlaceInteractivity) {
  if (!choice || container.conn.cancelled || container.conn.isClosed())
    return false;
  const { context } = container;
  const { placeStore, cardStore } = context;
  const current = placeStore.of(context, choice.response)?.interactivity;
  if (!current) return false;
  placeStore.pushPlaceResponse(current.response);
  if (
    placeStore.selectPlaceResponses.length < placeStore.selectPlaceRequiredCount
  )
    return true;
  if (!sendSelectPlaceResponse(container.conn, placeStore.selectPlaceResponses))
    return false;
  cardStore.inner.forEach((card) => (card.idleInteractivities = []));
  placeStore.clearAllInteractivity();
  placeStore.startPlaceSelection(1);
  return true;
}

export function cancelPlace(container: Container) {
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
  return true;
}
