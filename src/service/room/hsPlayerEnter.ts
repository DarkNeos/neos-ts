import { ygopro } from "@/api";
import { Container } from "@/container";
import { AudioActionType, playEffect } from "@/infra/audio";

import { acknowledgeRoom } from "./actions";

export default function handleHsPlayerEnter(
  container: Container,
  message: Extract<ygopro.YgoStocMsg, { msg: "stoc_hs_player_enter" }>,
) {
  const { name, pos } = message.stoc_hs_player_enter;
  if (pos < 0 || pos > 5) return;
  if (!container.context.headless)
    playEffect(AudioActionType.SOUND_PLAYER_ENTER);
  const room = container.context.roomStore;
  const player = room.players[pos];
  if (player && (!player.name || player.name === name)) {
    player.name = name;
  } else {
    acknowledgeRoom(container, pos);
    room.players[pos] = {
      name,
      state: ygopro.StocHsPlayerChange.State.NO_READY,
      isMe: pos === room.localSeat,
    };
  }
}
