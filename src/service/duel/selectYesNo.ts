import { getStrings, ygopro } from "@/api";
import { displayYesNoModal } from "@/ui/Duel/Message";

import type { Offer } from "./agent/bridge";

type MsgSelectYesNo = ygopro.StocGameMessage.MsgSelectYesNo;

export default async (selectYesNo: MsgSelectYesNo, offer?: Offer) => {
  const _player = selectYesNo.player;
  const effect_description = selectYesNo.effect_description;

  const msg = getStrings(effect_description);
  await displayYesNoModal(msg, false, 0, offer);
};
