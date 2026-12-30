import { getStrings, ygopro } from "@/api";

import type { Offer } from "./agent/bridge";
import { decisionsFor } from "./decisions";

type MsgSelectYesNo = ygopro.StocGameMessage.MsgSelectYesNo;

export default async (selectYesNo: MsgSelectYesNo, offer?: Offer) => {
  const _player = selectYesNo.player;
  const effect_description = selectYesNo.effect_description;

  const msg = getStrings(effect_description);
  await decisionsFor(offer).displayYesNoModal(msg, false, 0, offer);
};
