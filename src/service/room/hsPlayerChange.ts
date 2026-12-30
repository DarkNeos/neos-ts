import { ygopro } from "@/api";
import { Container } from "@/container";

import { acknowledgeRoom } from "./actions";

export default function handleHsPlayerChange(
  container: Container,
  message: Extract<ygopro.YgoStocMsg, { msg: "stoc_hs_player_change" }>,
) {
  const { pos, state, moved_pos: target } = message.stoc_hs_player_change;
  const room = container.context.roomStore;
  const State = ygopro.StocHsPlayerChange.State;
  if (pos < 0 || pos > 5) return;
  const player = room.players[pos];
  // Repeated status snapshots cannot acknowledge a new pending send.
  if (state !== player?.state)
    acknowledgeRoom(container, pos, state === State.READY);
  switch (state) {
    case State.MOVE:
      if (target === pos || target < 0 || target > 5 || !player) return;
      room.players[target] = player;
      room.players[pos] = undefined;
      // TYPE_CHANGE can arrive on either side of the move notification.
      if (room.localSeat === pos) room.selfType = target + 1;
      player.isMe = room.localSeat === target;
      break;
    case State.READY:
    case State.NO_READY:
      if (player) player.state = state;
      else
        room.players[pos] = { name: "", state, isMe: room.localSeat === pos };
      break;
    case State.TO_OBSERVER:
    case State.LEAVE:
      if (state === State.TO_OBSERVER) room.observerCount++;
      room.players[pos] = undefined;
      break;
  }
}
