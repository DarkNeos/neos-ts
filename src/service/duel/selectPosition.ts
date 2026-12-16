import { ygopro } from "@/api";
import { displayPositionModal } from "@/ui/Duel/Message";

import type { Offer } from "./agent/bridge";

type MsgSelectPosition = ygopro.StocGameMessage.MsgSelectPosition;

export default async (selectPosition: MsgSelectPosition, offer?: Offer) => {
  const _player = selectPosition.player;
  const positions = selectPosition.positions.map(
    (position) => position.position,
  );
  await displayPositionModal(positions, selectPosition.code, offer);
};
