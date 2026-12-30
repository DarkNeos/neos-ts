import { ygopro } from "@/api";
import i18next from "@/infra/i18n";

import type { Offer } from "./agent/bridge";
import { decisionsFor } from "./decisions";

export default async (
  mora: ygopro.StocGameMessage.MsgRockPaperScissors,
  offer?: Offer,
) => {
  const _player = mora.player;

  await decisionsFor(offer).displayOptionModal(
    i18next.t("WaitRoom:PlsRockPaperScissors"),
    [
      { info: i18next.t("WaitRoom:Rock"), response: 2 },
      { info: i18next.t("WaitRoom:Scissors"), response: 1 },
      { info: i18next.t("WaitRoom:Paper"), response: 3 },
    ],
    1,
    offer,
  );
};
