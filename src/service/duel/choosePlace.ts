import { sendSelectPlaceResponse, ygopro } from "@/api";
import type { Container } from "@/container";
import { currentUIContainer } from "@/container/compat";
import type { PlaceInteractivity } from "@/stores";
import type { DuelActionInitiator } from "@/stores/duelAction";
import { DuelChoice } from "@/stores/duelChoice";
import { openPlacement } from "@/stores/placement";

type Place = NonNullable<PlaceInteractivity>["response"];
let release: (() => void) | undefined;
const choice = new DuelChoice<Place[]>(() => {
  const close = release;
  release = undefined;
  close?.();
});

export function resetPlacement() {
  choice.reset();
}

export function beginPlacement(
  container: Container,
  places: Place[],
  count: number,
  cancelPlayer?: number,
) {
  choice.reset();
  const { placeStore, cardStore } = container.context;
  placeStore.clearAllInteractivity();
  placeStore.startPlaceSelection(count);
  const selected = placeStore.selectPlaceResponses;
  const owns = () => selected === placeStore.selectPlaceResponses;
  release = () => {
    if (!owns()) return;
    placeStore.startPlaceSelection(1);
    placeStore.clearAllInteractivity();
    for (const card of cardStore.inner) card.idleInteractivities = [];
  };
  const request = openPlacement(
    choice,
    places,
    selected,
    placeStore.selectPlaceRequiredCount,
    ygopro.CardZone.MZONE,
    cancelPlayer === undefined
      ? undefined
      : {
          controller: cancelPlayer,
          zone: ygopro.CardZone.EMPTY,
          sequence: 0,
        },
    {
      eligible: () =>
        owns() &&
        currentUIContainer() === container &&
        !container.conn.cancelled &&
        !container.conn.isClosed(),
      respond: (places) => sendSelectPlaceResponse(container.conn, places),
    },
  );
  placeStore.cancelPlacement = request.cancelPlacement;
  return request;
}

export function choosePlace(
  container: Container,
  candidate: PlaceInteractivity,
  initiator: DuelActionInitiator = "human",
) {
  return (
    currentUIContainer() === container &&
    !!candidate &&
    candidate.pick(initiator)
  );
}
