import { ygopro } from "../../../protocol";
import adaptSelectBattleCmdResponse from "./selectBattleCmd";
import adaptSelectCounterResponse from "./selectCounter";
import adaptSelectEffectYnResponse from "./selectEffectYn";
import adaptSelectIdleCmdResponse from "./selectIdleCmd";
import adaptSelectMultiResponse from "./selectMulti";
import adaptSelectOptionResponse from "./selectOption";
import adaptSelectPlaceResponse from "./selectPlace";
import adaptSelectPositionResponse from "./selectPosition";
import adaptSelectSingleResponse from "./selectSingle";
import adaptSortCardResponse from "./sortCard";

export default function encodeResponse(
  response: ygopro.CtosGameMsgResponse,
): Uint8Array {
  switch (response.gameMsgResponse) {
    case "select_idle_cmd":
      return adaptSelectIdleCmdResponse(response.select_idle_cmd);
    case "select_place":
      return adaptSelectPlaceResponse(response.select_place);
    case "select_multi":
      return adaptSelectMultiResponse(response.select_multi);
    case "select_single":
      return adaptSelectSingleResponse(response.select_single);
    case "select_effect_yn":
      return adaptSelectEffectYnResponse(response.select_effect_yn);
    case "select_position":
      return adaptSelectPositionResponse(response.select_position);
    case "select_option":
      return adaptSelectOptionResponse(response.select_option);
    case "select_battle_cmd":
      return adaptSelectBattleCmdResponse(response.select_battle_cmd);
    case "select_counter_response":
      return adaptSelectCounterResponse(response.select_counter_response);
    case "sort_card":
      return adaptSortCardResponse(response.sort_card);
  }
}
