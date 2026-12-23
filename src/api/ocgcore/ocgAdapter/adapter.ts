import * as wire from "ygopro-msg-encode";

import i18next from "../../../infra/i18n.ts";
import { ygopro } from "../protocol";
import { decodeGame } from "./decodeGame";
import { decodeHand } from "./handType";
import type { YgoProPacket } from "./packet";

function message<T extends wire.YGOProStocBase>(
  Type: new () => T,
  packet: YgoProPacket,
): T {
  return new Type().fromPayload(packet.exData);
}

/** 保留 Neos 的网络分包和业务对象，包体统一由编码库读取。 */
export function adaptStoc(packet: YgoProPacket): ygopro.YgoStocMsg {
  switch (packet.proto) {
    case wire.YGOProStocReplay.identifier:
      return { msg: "stoc_replay", payload: packet.exData };
    case wire.YGOProStocFieldFinish.identifier:
      return { msg: "stoc_field_finish" };
    case wire.YGOProStocTeammateSurrender.identifier:
      return { msg: "stoc_teammate_surrender" };
    case wire.YGOProStocTpResult.identifier:
    case wire.YGOProStocCreateGame.identifier:
    case wire.YGOProStocLeaveGame.identifier:
      return {
        msg: "stoc_reserved",
        opcode: packet.proto,
        payload: packet.exData,
      };
    case wire.YGOProStocGameMsg.identifier:
      return { msg: "stoc_game_msg", stoc_game_msg: decodeGame(packet.exData) };
    case wire.YGOProStocJoinGame.identifier: {
      if (packet.exData.length > 0 && packet.exData.length < 20)
        throw new Error(i18next.t("Errors:RoomLength"));
      const info =
        packet.exData.length >= 20
          ? message(wire.YGOProStocJoinGame, packet).info
          : undefined;
      return {
        msg: "stoc_join_game",
        stoc_join_game: new ygopro.StocJoinGame(
          info
            ? {
                ...info,
                no_check_deck: !!info.no_check_deck,
                no_shuffle_deck: !!info.no_shuffle_deck,
              }
            : { time_limit: -1 },
        ),
      };
    }
    case wire.YGOProStocChat.identifier: {
      const bytes = packet.exData;
      if (
        bytes.length < 4 ||
        bytes.length > 514 ||
        bytes.length % 2 ||
        bytes.at(-1) ||
        bytes.at(-2)
      )
        throw new Error(i18next.t("Errors:ChatLength"));
      const m = message(wire.YGOProStocChat, packet);
      return {
        msg: "stoc_chat",
        stoc_chat: { player: m.player_type, msg: m.msg.split("\0", 1)[0] },
      };
    }
    case wire.YGOProStocHsPlayerEnter.identifier: {
      const m = message(wire.YGOProStocHsPlayerEnter, packet);
      return {
        msg: "stoc_hs_player_enter",
        stoc_hs_player_enter: {
          name: m.name,
          pos: m.pos,
        },
      };
    }
    case wire.YGOProStocHsPlayerChange.identifier: {
      const { status } = message(wire.YGOProStocHsPlayerChange, packet);
      const pos = status >> 4;
      const state = status & 15;
      const S = ygopro.StocHsPlayerChange.State;
      return {
        msg: "stoc_hs_player_change",
        stoc_hs_player_change: {
          pos,
          state:
            pos >= 6
              ? S.UNKNOWN
              : state < 6
              ? S.MOVE
              : (
                  {
                    8: S.TO_OBSERVER,
                    9: S.READY,
                    10: S.NO_READY,
                    11: S.LEAVE,
                  } as Record<number, ygopro.StocHsPlayerChange.State>
                )[state] ?? S.UNKNOWN,
          moved_pos: pos < 6 && state < 6 ? state : 0,
        },
      };
    }
    case wire.YGOProStocHsWatchChange.identifier:
      return {
        msg: "stoc_hs_watch_change",
        stoc_hs_watch_change: {
          count: message(wire.YGOProStocHsWatchChange, packet).watch_count,
        },
      };
    case wire.YGOProStocTypeChange.identifier: {
      const { type } = message(wire.YGOProStocTypeChange, packet);
      const pos = type & 15;
      return {
        msg: "stoc_type_change",
        stoc_type_change: {
          is_host: type >> 4 !== 0,
          self_type:
            pos === 7
              ? ygopro.StocTypeChange.SelfType.OBSERVER
              : pos <= 5
              ? pos + 1
              : ygopro.StocTypeChange.SelfType.UNKNOWN,
        },
      };
    }
    case wire.YGOProStocHandResult.identifier: {
      const m = message(wire.YGOProStocHandResult, packet);
      return {
        msg: "stoc_hand_result",
        stoc_hand_result: {
          meResult: decodeHand(m.res1),
          opResult: decodeHand(m.res2),
        },
      };
    }
    case wire.YGOProStocDeckCount.identifier: {
      const m = message(wire.YGOProStocDeckCount, packet);
      return {
        msg: "stoc_deck_count",
        stoc_deck_count: {
          meMain: m.player0DeckCount.main,
          meExtra: m.player0DeckCount.extra,
          meSide: m.player0DeckCount.side,
          opMain: m.player1DeckCount.main,
          opExtra: m.player1DeckCount.extra,
          opSide: m.player1DeckCount.side,
        },
      };
    }
    case wire.YGOProStocTimeLimit.identifier: {
      const m = message(wire.YGOProStocTimeLimit, packet);
      return {
        msg: "stoc_time_limit",
        stoc_time_limit: {
          player: m.player,
          left_time: m.left_time,
        },
      };
    }
    case wire.YGOProStocErrorMsg.identifier: {
      const m = message(wire.YGOProStocErrorMsg, packet);
      return {
        msg: "stoc_error_msg",
        stoc_error_msg: {
          error_type: Number(m.msg),
          error_code: m.code,
        },
      };
    }
    case wire.YGOProStocSelectHand.identifier:
      message(wire.YGOProStocSelectHand, packet);
      return { msg: "stoc_select_hand", stoc_select_hand: {} };
    case wire.YGOProStocSelectTp.identifier:
      message(wire.YGOProStocSelectTp, packet);
      return { msg: "stoc_select_tp", stoc_select_tp: {} };
    case wire.YGOProStocDuelStart.identifier:
      message(wire.YGOProStocDuelStart, packet);
      return { msg: "stoc_duel_start", stoc_duel_start: {} };
    case wire.YGOProStocDuelEnd.identifier:
      message(wire.YGOProStocDuelEnd, packet);
      return { msg: "stoc_duel_end", stoc_duel_end: {} };
    case wire.YGOProStocChangeSide.identifier:
      message(wire.YGOProStocChangeSide, packet);
      return { msg: "stoc_change_side", stoc_change_side: {} };
    case wire.YGOProStocWaitingSide.identifier:
      message(wire.YGOProStocWaitingSide, packet);
      return { msg: "stoc_waiting_side", stoc_waiting_side: {} };
    default:
      return { msg: "none" };
  }
}
