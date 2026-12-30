import { sendSelectPlaceResponse, ygopro } from "@/api";
import type { Container } from "@/container";
import { isCurrent } from "@/container/compat";
import type { PlaceInteractivity } from "@/stores";
import type { DuelActionInitiator } from "@/stores/duelAction";
import { DuelChoice } from "@/stores/duelChoice";
import { type DuelScope, uiScope } from "@/stores/duelDialogs";
import { openPlacement } from "@/stores/placement";

type Place = NonNullable<PlaceInteractivity>["response"];

export function choosePlaceFor(container: Container) {
  return container.context.scope.use(createPlacement);
}
function createPlacement(scope: DuelScope) {
  let release: (() => void) | undefined;
  const choice = new DuelChoice<Place[]>(() => {
    const close = release;
    release = undefined;
    close?.();
  }, scope);

  function resetPlacement() {
    choice.reset();
  }

  function beginPlacement(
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
          isCurrent(container) &&
          !container.conn.cancelled &&
          !container.conn.isClosed(),
        respond: (places) => sendSelectPlaceResponse(container.conn, places),
      },
    );
    placeStore.cancelPlacement = request.cancelPlacement;
    return request;
  }

  return { resetPlacement, beginPlacement };
}
export const { resetPlacement, beginPlacement } = uiScope.use(createPlacement);

export function choosePlace(
  container: Container,
  candidate: PlaceInteractivity,
  initiator: DuelActionInitiator = "human",
) {
  return isCurrent(container) && !!candidate && candidate.pick(initiator);
}
