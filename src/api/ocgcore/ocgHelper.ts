/*
 * 一些发ygopro协议数据包的辅助函数，用于简化业务代码。
 *
 * */
import { WebSocketStream } from "@/infra";
import { sendSocketData } from "@/middleware/socket";
import { IDeck } from "@/stores";

import { encodeCtos } from "./ocgAdapter/encodeCtos";
import { ygopro } from "./protocol";

interface SelectPlaceResponseValue {
  controller: number;
  zone: ygopro.CardZone;
  sequence: number;
}

export function sendUpdateDeck(conn: WebSocketStream, deck: IDeck) {
  const updateDeck: ygopro.YgoCtosMsg = {
    msg: "ctos_update_deck",
    ctos_update_deck: {
      main: deck.main,
      extra: deck.extra,
      side: deck.side,
    },
  };

  const payload = encodeCtos(updateDeck);

  return sendSocketData(conn, payload);
}

export function sendHsReady(conn: WebSocketStream) {
  const hasReady: ygopro.YgoCtosMsg = {
    msg: "ctos_hs_ready",
    ctos_hs_ready: {},
  };
  const payload = encodeCtos(hasReady);

  return sendSocketData(conn, payload);
}

export function sendHsNotReady(conn: WebSocketStream) {
  const hasNotReady: ygopro.YgoCtosMsg = {
    msg: "ctos_hs_not_ready",
    ctos_hs_not_ready: {},
  };
  const payload = encodeCtos(hasNotReady);

  return sendSocketData(conn, payload);
}

export function sendHsToObserver(conn: WebSocketStream) {
  const hasToObserver: ygopro.YgoCtosMsg = {
    msg: "ctos_hs_to_observer",
    ctos_hs_to_observer: {},
  };
  const payload = encodeCtos(hasToObserver);

  sendSocketData(conn, payload);
}

export function sendHsToDuelList(conn: WebSocketStream) {
  const hasToDuelList: ygopro.YgoCtosMsg = {
    msg: "ctos_hs_to_duel_list",
    ctos_hs_to_duel_list: {},
  };
  const payload = encodeCtos(hasToDuelList);

  sendSocketData(conn, payload);
}

export function sendHsStart(conn: WebSocketStream) {
  const hasStart: ygopro.YgoCtosMsg = {
    msg: "ctos_hs_start",
    ctos_hs_start: {},
  };
  const payload = encodeCtos(hasStart);

  return sendSocketData(conn, payload);
}

export function sendPlayerInfo(ws: WebSocket, player: string) {
  const playerInfo: ygopro.YgoCtosMsg = {
    msg: "ctos_player_info",
    ctos_player_info: {
      name: player,
    },
  };
  ws.send(encodeCtos(playerInfo));
}

export function sendJoinGame(ws: WebSocket, version: number, passWd: string) {
  const joinGame: ygopro.YgoCtosMsg = {
    msg: "ctos_join_game",
    ctos_join_game: {
      version, // todo: use config
      gameid: 0,
      passwd: passWd,
    },
  };
  ws.send(encodeCtos(joinGame));
}

export function sendHandResult(conn: WebSocketStream, result: string) {
  let hand = ygopro.HandType.UNKNOWN;
  if (result === "scissors") {
    hand = ygopro.HandType.SCISSORS;
  } else if (result === "rock") {
    hand = ygopro.HandType.ROCK;
  } else if (result === "paper") {
    hand = ygopro.HandType.PAPER;
  }

  const handResult: ygopro.YgoCtosMsg = {
    msg: "ctos_hand_result",
    ctos_hand_result: {
      hand,
    },
  };
  const payload = encodeCtos(handResult);

  return sendSocketData(conn, payload);
}

export function sendTpResult(conn: WebSocketStream, isFirst: boolean) {
  let tp = ygopro.CtosTpResult.TpType.UNKNOWN;
  if (isFirst) {
    tp = ygopro.CtosTpResult.TpType.FIRST;
  } else {
    tp = ygopro.CtosTpResult.TpType.SECOND;
  }

  const tpResult: ygopro.YgoCtosMsg = {
    msg: "ctos_tp_result",
    ctos_tp_result: {
      tp,
    },
  };
  const payload = encodeCtos(tpResult);

  return sendSocketData(conn, payload);
}

export function sendTimeConfirm(conn: WebSocketStream) {
  const timeConfirm: ygopro.YgoCtosMsg = {
    msg: "ctos_time_confirm",
    ctos_time_confirm: {},
  };
  const payload = encodeCtos(timeConfirm);

  sendSocketData(conn, payload);
}

export function sendSurrender(conn: WebSocketStream) {
  const surrender: ygopro.YgoCtosMsg = {
    msg: "ctos_surrender",
    ctos_surrender: {},
  };
  const payload = encodeCtos(surrender);

  sendSocketData(conn, payload);
}

export function sendChat(conn: WebSocketStream, message: string) {
  const chat: ygopro.YgoCtosMsg = { msg: "ctos_chat", ctos_chat: { message } };
  const payload = encodeCtos(chat);

  return sendSocketData(conn, payload);
}

export function sendSelectIdleCmdResponse(
  conn: WebSocketStream,
  value: number,
) {
  const response: ygopro.YgoCtosMsg = {
    msg: "ctos_response",
    ctos_response: {
      gameMsgResponse: "select_idle_cmd",
      select_idle_cmd: {
        code: value,
      },
    },
  };
  const payload = encodeCtos(response);

  return sendSocketData(conn, payload);
}

export function sendSelectPlaceResponse(
  conn: WebSocketStream,
  value: SelectPlaceResponseValue | SelectPlaceResponseValue[],
) {
  const values = Array.isArray(value) ? value : [value];
  const first = values[0];
  const response: ygopro.YgoCtosMsg = {
    msg: "ctos_response",
    ctos_response: {
      gameMsgResponse: "select_place",
      select_place: {
        player: first.controller,
        zone: first.zone,
        sequence: first.sequence,
        places: values.map((place) => ({
          player: place.controller,
          zone: place.zone,
          sequence: place.sequence,
        })),
      },
    },
  };
  const payload = encodeCtos(response);

  return sendSocketData(conn, payload);
}

export function sendSelectMultiResponse(
  conn: WebSocketStream,
  value: number[],
) {
  const response: ygopro.YgoCtosMsg = {
    msg: "ctos_response",
    ctos_response: {
      gameMsgResponse: "select_multi",
      select_multi: {
        selected_ptrs: value,
      },
    },
  };
  const payload = encodeCtos(response);

  return sendSocketData(conn, payload);
}

export function sendSelectSingleResponse(conn: WebSocketStream, value: number) {
  const response: ygopro.YgoCtosMsg = {
    msg: "ctos_response",
    ctos_response: {
      gameMsgResponse: "select_single",
      select_single: {
        selected_ptr: value,
      },
    },
  };
  const payload = encodeCtos(response);

  return sendSocketData(conn, payload);
}

export function sendSelectEffectYnResponse(
  conn: WebSocketStream,
  value: boolean,
) {
  const response: ygopro.YgoCtosMsg = {
    msg: "ctos_response",
    ctos_response: {
      gameMsgResponse: "select_effect_yn",
      select_effect_yn: {
        selected: value,
      },
    },
  };
  const payload = encodeCtos(response);

  return sendSocketData(conn, payload);
}

export function sendSelectPositionResponse(
  conn: WebSocketStream,
  value: ygopro.CardPosition,
) {
  const response: ygopro.YgoCtosMsg = {
    msg: "ctos_response",
    ctos_response: {
      gameMsgResponse: "select_position",
      select_position: {
        position: value,
      },
    },
  };
  const payload = encodeCtos(response);

  return sendSocketData(conn, payload);
}

export function sendSelectOptionResponse(conn: WebSocketStream, value: number) {
  const response: ygopro.YgoCtosMsg = {
    msg: "ctos_response",
    ctos_response: {
      gameMsgResponse: "select_option",
      select_option: {
        code: value,
      },
    },
  };
  const payload = encodeCtos(response);

  return sendSocketData(conn, payload);
}

export function sendSelectBattleCmdResponse(
  conn: WebSocketStream,
  value: number,
) {
  const response: ygopro.YgoCtosMsg = {
    msg: "ctos_response",
    ctos_response: {
      gameMsgResponse: "select_battle_cmd",
      select_battle_cmd: {
        selected_cmd: value,
      },
    },
  };
  const payload = encodeCtos(response);

  return sendSocketData(conn, payload);
}

export function sendSelectCounterResponse(
  conn: WebSocketStream,
  counts: number[],
) {
  const response: ygopro.YgoCtosMsg = {
    msg: "ctos_response",
    ctos_response: {
      gameMsgResponse: "select_counter_response",
      select_counter_response: {
        selected_count: counts,
      },
    },
  };
  const payload = encodeCtos(response);

  return sendSocketData(conn, payload);
}

export function sendSortCardResponse(
  conn: WebSocketStream,
  sortedIndexes: number[],
) {
  const response: ygopro.YgoCtosMsg = {
    msg: "ctos_response",
    ctos_response: {
      gameMsgResponse: "sort_card",
      sort_card: {
        sorted_index: sortedIndexes,
      },
    },
  };
  const payload = encodeCtos(response);

  return sendSocketData(conn, payload);
}
