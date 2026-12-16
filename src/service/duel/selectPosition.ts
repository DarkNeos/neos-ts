import { ygopro } from "@/api";

import type { Offer } from "./agent/bridge";
import { displayPositionModal } from "./decisions";

type MsgSelectPosition = ygopro.StocGameMessage.MsgSelectPosition;

export default async (selectPosition: MsgSelectPosition, offer?: Offer) => {
  const _player = selectPosition.player;
  const positions = selectPosition.positions.map(
    (position) => position.position,
  );
  await displayPositionModal(positions, selectPosition.code, offer);
};
