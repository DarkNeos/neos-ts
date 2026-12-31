import { ygopro } from "@/api";

import type { Offer } from "./agent/bridge";
import { decisionsFor } from "./decisions";

type MsgSelectPosition = ygopro.StocGameMessage.MsgSelectPosition;

export default async (selectPosition: MsgSelectPosition, offer?: Offer) => {
  const _player = selectPosition.player;
  const positions = selectPosition.positions.map(
    (position) => position.position,
  );
  await decisionsFor(offer).displayPositionModal(
    positions,
    selectPosition.code,
    offer,
  );
};
