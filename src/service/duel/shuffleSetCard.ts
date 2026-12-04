import { ygopro } from "@/api";
import type { Container } from "@/container";
import { AudioActionType, playEffect } from "@/infra/audio";
import { callCardMove } from "@/ui/Duel/PlayMat/Card";

export default async (
  { context }: Container,
  {
    from_locations,
    overlay_locations,
  }: ygopro.StocGameMessage.MsgShuffleSetCard,
) => {
  playEffect(AudioActionType.SOUND_SHUFFLE);
  const store = context.cardStore;
  // Snapshot identities and attachments before the first slot changes.
  const groups = from_locations.map(({ zone, controller, sequence }) => ({
    host: store.at(zone, controller, sequence),
    materials: store.findOverlay(zone, controller, sequence),
  }));
  for (const { host } of groups) {
    if (!host) continue;
    context.matStore.clearChainBindings([host.uuid]);
    store.resetFieldState(host);
    host.descriptionHints = {};
    host.code = 0;
    host.meta = { id: 0, data: {}, text: {} };
    host.originalData = undefined;
  }
  // The core publishes a destination only for a host with materials.
  // The host client swaps each known card with the current occupant of its destination.
  for (const [i, { host }] of groups.entries()) {
    const dest = overlay_locations[i];
    if (!host || !dest || dest.zone === ygopro.CardZone.EMPTY) continue;
    const displaced = store.at(dest.zone, dest.controller, dest.sequence);
    if (!displaced || displaced === host) continue;
    displaced.location.sequence = host.location.sequence;
    host.location.sequence = dest.sequence;
  }
  await Promise.all(
    groups.flatMap(({ host, materials }) => {
      if (!host) return [];
      for (const material of materials)
        material.location.sequence = host.location.sequence;
      return [host, ...materials].map((card) => callCardMove(card.uuid));
    }),
  );
};
