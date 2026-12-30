import { ygopro } from "@/api";
import type { Container } from "@/container";
import { AudioActionType, playEffect } from "@/infra/audio";
import { callCardMove, callSetCardShuffle } from "@/ui/Duel/PlayMat/Card";

export default async (
  { context, conn }: Container,
  {
    from_locations,
    overlay_locations,
  }: ygopro.StocGameMessage.MsgShuffleSetCard,
) => {
  if (conn.cancelled) return;
  if (!context.headless) playEffect(AudioActionType.SOUND_SHUFFLE);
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
  const hosts = groups.flatMap(({ host }) => (host ? [host] : []));
  const abort = new AbortController();
  const unregister = context.scope.register(() => abort.abort(), true);
  try {
    const attachments = groups.flatMap(({ host, materials }) => {
      if (!host) return [];
      return materials.map((material) => {
        material.location.sequence = host.location.sequence;
        if (!context.headless) return callCardMove(material.uuid);
      });
    });
    await Promise.all([
      !context.headless && callSetCardShuffle(hosts, abort.signal),
      ...attachments,
    ]);
  } finally {
    unregister();
  }
};
