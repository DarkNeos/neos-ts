import { ChatColor } from "ygopro-msg-encode";

import type { ygopro } from "../../api/ocgcore/protocol.ts";

export interface PreviousRoom {
  host: boolean;
  peers: string[];
  rules: ygopro.StocJoinGame;
}

// The list clips long names at 19 UTF-16 units including the status prefix.
// Only the original full code may be sent to JOIN_GAME.
export function waitingTitle(code: string) {
  const title = "W|" + code.trim();
  if (title.length <= 19) return title;
  // A cut surrogate pair is decoded as a replacement character on the wire.
  return title.slice(0, 17).replace(/[\uD800-\uDBFF]$/, "\uFFFD") + "..";
}

// SRVPro and SRVPro2 announce pre_reconnecting_to_room in system chat
// before replaying the old JOIN_GAME and seats. Sending the deck at that
// point would resume the old duel. Match the server notices, not player text.
export const reconnectNotice =
  /你有未完成的对局|reconnected to your previous game|reconectado a tu juego anterior|이전 게임에 다시 연결|先程のゲームに再接続|pre_reconnecting_to_room/i;

// The old room can still accept an observer and even send its duel history.
// Hold the entire handshake until the server confirms a fresh player seat.
export class RematchHandshake {
  private joined = false;
  private seat?: number;
  private names = new Map<number, string>();
  private readonly previous: PreviousRoom;

  constructor(previous: PreviousRoom) {
    this.previous = previous;
  }

  get confirmed() {
    if (!this.joined || this.seat === undefined || !this.names.get(this.seat))
      return false;
    return this.previous.host || this.names.size > 1;
  }

  accept(message: ygopro.YgoStocMsg) {
    const { rules, host, peers } = this.previous;
    switch (message.msg) {
      case "stoc_join_game": {
        const incoming = message.stoc_join_game;
        if (
          this.joined ||
          (Object.keys(rules) as (keyof typeof rules)[]).some(
            (key) => rules[key] !== incoming[key],
          )
        )
          throw new Error("Room rules changed");
        this.joined = true;
        break;
      }
      case "stoc_type_change": {
        const { is_host, self_type } = message.stoc_type_change;
        const seat = self_type - 1;
        if (seat < 0 || seat >= (rules.mode === 2 ? 4 : 2) || is_host !== host)
          throw new Error("Unexpected rematch seat");
        this.seat = seat;
        break;
      }
      case "stoc_hs_player_enter": {
        const { pos, name } = message.stoc_hs_player_enter;
        this.names.set(pos, name);
        break;
      }
      case "stoc_chat":
        if (
          !this.joined &&
          message.stoc_chat.player === ChatColor.BABYBLUE &&
          reconnectNotice.test(message.stoc_chat.msg)
        )
          throw new Error("Previous duel is still reconnectable");
        break;
      case "stoc_hs_watch_change":
      case "stoc_hs_player_change":
        break;
      default:
        throw new Error("Room is not waiting");
    }
    if (this.seat !== undefined)
      for (const [pos, name] of this.names)
        if (pos !== this.seat && !peers.includes(name))
          throw new Error("Unexpected rematch opponent");
  }
}
