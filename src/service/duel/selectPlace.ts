import { sendSelectPlaceResponse, ygopro } from "@/api";
import { Container } from "@/container";
import { InteractType } from "@/stores";

import { publishAgentPrompt } from "./agent/bridge";
import { choosePlaceFor } from "./choosePlace";
import { captureRequest } from "./request";

type MsgSelectPlace = ygopro.StocGameMessage.MsgSelectPlace;

export default async (container: Container, selectPlace: MsgSelectPlace) => {
  const conn = container.conn;
  const context = container.context;
  const { beginPlacement, resetPlacement } = choosePlaceFor(container);
  resetPlacement();
  if (
    !selectPlace.cancelable &&
    selectPlace.count === 1 &&
    selectPlace.places.length === 1
  ) {
    const current = captureRequest(container);
    const place = selectPlace.places[0];
    if (
      sendSelectPlaceResponse(conn, {
        controller: place.controller,
        zone: place.zone,
        sequence: place.sequence,
      }) ||
      !current() ||
      conn.isClosed()
    )
      return;
  }

  const request = beginPlacement(
    container,
    selectPlace.places,
    selectPlace.count,
    selectPlace.cancelable ? selectPlace.player : undefined,
  );
  for (const candidate of request.candidates) {
    const place = candidate.response;
    if (![ygopro.CardZone.MZONE, ygopro.CardZone.SZONE].includes(place.zone))
      continue;
    const block = context.placeStore.of(context, place);
    if (block)
      block.interactivity = {
        interactType: InteractType.PLACE_SELECTABLE,
        ...candidate,
      };
  }
  publishAgentPrompt(container, "place", selectPlace.player);
};
