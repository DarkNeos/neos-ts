import { sendSelectPlaceResponse, ygopro } from "@/api";
import { Container } from "@/container";
import { InteractType } from "@/stores";

type MsgSelectPlace = ygopro.StocGameMessage.MsgSelectPlace;

export default (
  container: Container,
  selectPlace: MsgSelectPlace,
  hint?: string,
) => {
  const conn = container.conn;
  const context = container.context;
  const { placeStore } = context;
  if (
    !selectPlace.cancelable &&
    selectPlace.count === 1 &&
    selectPlace.places.length === 1
  ) {
    const place = selectPlace.places[0];
    if (sendSelectPlaceResponse(conn, place)) return;
  }

  if (conn.cancelled || conn.isClosed()) return;
  placeStore.selectionHint = hint ?? "";
  placeStore.selectPlaceRequiredCount = Math.max(1, selectPlace.count);
  placeStore.cancelPlacePlayer = selectPlace.cancelable
    ? selectPlace.player
    : null;
  for (const place of selectPlace.places) {
    switch (place.zone) {
      case ygopro.CardZone.MZONE:
      case ygopro.CardZone.SZONE:
        const block = context.placeStore.of(context, place);
        if (block) {
          block.interactivity = {
            interactType: InteractType.PLACE_SELECTABLE,
            response: {
              controller: place.controller,
              zone: place.zone,
              sequence: place.sequence,
            },
          };
        }
        break;
    }
  }
};
