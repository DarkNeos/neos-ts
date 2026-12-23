import YGOProDeck from "ygopro-deck-encode";
import * as wire from "ygopro-msg-encode";

import i18next from "../../../infra/i18n.ts";
import { ygopro } from "../protocol";
import encodeResponse from "./ctos/ctosGameMsgResponse/mod";

/** 业务对象只在此转换，网络长度、字符串和协议包体交给编码库。 */
export function encodeCtos(
  command: ygopro.YgoCtosMsg,
): Uint8Array<ArrayBuffer> {
  let message: wire.YGOProCtosBase;
  switch (command.msg) {
    case "ctos_create_game":
      message = new wire.YGOProCtosCreateGame().fromPartial({
        info: {
          ...command.info,
          no_check_deck: Number(command.info.no_check_deck),
          no_shuffle_deck: Number(command.info.no_shuffle_deck),
        },
        name: command.name.slice(0, 19),
        pass: command.pass.slice(0, 19),
      });
      break;
    case "ctos_leave_game":
      message = new wire.YGOProCtosLeaveGame();
      break;
    case "ctos_request_field":
      message = new wire.YGOProCtosRequestField();
      break;
    case "ctos_hs_kick":
      message = new wire.YGOProCtosKick().fromPartial({ pos: command.pos });
      break;
    case "ctos_external_address":
      message = new wire.YGOProCtosExternalAddress().fromPartial({
        real_ip: command.ip,
        hostname: command.hostname.slice(0, 255),
      });
      break;
    case "ctos_player_info":
      message = new wire.YGOProCtosPlayerInfo().fromPartial({
        name: command.ctos_player_info.name.slice(0, 19),
      });
      break;
    case "ctos_join_game":
      message = new wire.YGOProCtosJoinGame().fromPartial({
        version: command.ctos_join_game.version,
        gameid: command.ctos_join_game.gameid,
        pass: command.ctos_join_game.passwd,
      });
      break;
    case "ctos_update_deck":
      message = new wire.YGOProCtosUpdateDeck().fromPartial({
        deck: new YGOProDeck({
          main: command.ctos_update_deck.main,
          extra: command.ctos_update_deck.extra,
          side: command.ctos_update_deck.side,
        }),
      });
      break;
    case "ctos_response":
      // 选择值沿用现有 UI 语义，外层 CTOS 编码统一交给库。
      message = new wire.YGOProCtosResponse().fromPartial({
        response: encodeResponse(command.ctos_response),
      });
      break;
    case "ctos_chat":
      message = new wire.YGOProCtosChat().fromPartial({
        msg: command.ctos_chat.message.split("\0", 1)[0].slice(0, 255),
      });
      break;
    case "ctos_hand_result":
      message = new wire.YGOProCtosHandResult().fromPartial({
        // 服务器使用 1=剪刀、2=石头、3=布，不能直接传内部 HandType 枚举。
        res: (command.ctos_hand_result.hand === ygopro.HandType.SCISSORS
          ? 1
          : command.ctos_hand_result.hand === ygopro.HandType.ROCK
          ? 2
          : command.ctos_hand_result.hand === ygopro.HandType.PAPER
          ? 3
          : 0) as wire.HandResult,
      });
      break;
    case "ctos_tp_result":
      message = new wire.YGOProCtosTpResult().fromPartial({
        res:
          command.ctos_tp_result.tp === ygopro.CtosTpResult.TpType.FIRST
            ? 1
            : 0,
      });
      break;
    case "ctos_hs_ready":
      message = new wire.YGOProCtosHsReady();
      break;
    case "ctos_hs_not_ready":
      message = new wire.YGOProCtosHsNotReady();
      break;
    case "ctos_hs_start":
      message = new wire.YGOProCtosHsStart();
      break;
    case "ctos_hs_to_duel_list":
      message = new wire.YGOProCtosHsToDuelist();
      break;
    case "ctos_hs_to_observer":
      message = new wire.YGOProCtosHsToObserver();
      break;
    case "ctos_surrender":
      message = new wire.YGOProCtosSurrender();
      break;
    case "ctos_time_confirm":
      message = new wire.YGOProCtosTimeConfirm();
      break;
    default:
      throw new Error(i18next.t("Errors:Encode"));
  }
  const frame = message.toFullPayload();
  if (frame.length - 2 > 0xffff)
    throw new RangeError(i18next.t("Errors:FrameLimit"));
  return new Uint8Array(frame);
}
