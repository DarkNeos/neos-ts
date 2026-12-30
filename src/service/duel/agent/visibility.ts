import { ygopro } from "@/api";
import { isGraveInspectionBlocked } from "@/api/duelHints";
import type { Container } from "@/container";
import type { CardType } from "@/stores";

import type { Side } from "./session";

const { HAND, EXTRA, GRAVE, REMOVED, MZONE, SZONE } = ygopro.CardZone;
const { FACEUP, FACEUP_ATTACK, FACEUP_DEFENSE } = ygopro.CardPosition;
function visibleIdentity(card: CardType, side: Side) {
  const { zone, position } = card.location;
  if (!card.code) return false;
  if (zone === HAND) return side === "self" || card.handCode === card.code;
  return (
    [GRAVE, REMOVED, MZONE, SZONE, EXTRA].includes(zone) &&
    [FACEUP, FACEUP_ATTACK, FACEUP_DEFENSE].includes(position)
  );
}

// Materials inherit visibility from the host at the same field slot.
export function knownIdentity(container: Container, card: CardType) {
  const { cardStore, matStore } = container.context;
  const { controller, zone, sequence, is_overlay } = card.location;
  const side = matStore.isMe(controller) ? "self" : "opponent";
  if (!is_overlay) return visibleIdentity(card, side);
  const host = cardStore.at(zone, controller, sequence);
  return !!(
    card.code &&
    [MZONE, SZONE].includes(zone) &&
    host &&
    visibleIdentity(host, side)
  );
}

// An offered identity for a card on the other side must also be known on
// this seat's board. Explicit reveals have a separate, temporary prompt.
export function disclosed(
  container: Container,
  code?: number,
  location?: ygopro.CardLocation,
) {
  if (!code) return false;
  if (!location) return true;
  const { cardStore, matStore } = container.context;
  if (isGraveInspectionBlocked(location, matStore)) return false;
  if (matStore.isMe(location.controller)) return true;
  const card = cardStore.find(location);
  return !!card && card.code === code && knownIdentity(container, card);
}
