import { ygopro } from "@/api";

import type { Offer } from "./agent/bridge";
import { displayOptionModal } from "./decisions";

export default async (
  mora: ygopro.StocGameMessage.MsgRockPaperScissors,
  offer?: Offer,
) => {
  const _player = mora.player;

  // TODO: I18n
  await displayOptionModal(
    "请选择猜拳",
    [
      { info: "石头", response: 2 },
      { info: "剪刀", response: 1 },
      { info: "布", response: 3 },
    ],
    1,
    offer,
  );
};
