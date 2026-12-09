import { ygopro } from "@/api";
import { Container } from "@/container";
import { replayStore } from "@/stores";
import { showWaiting } from "@/ui/Duel/Message";

import onAnnounce from "./announce";
import onMsgAttack from "./attack";
import onMsgAttackDisable from "./attackDisable";
import onMsgBecomeTarget from "./becomeTarget";
import onMsgChainEnd from "./chainEnd";
import onMsgChaining from "./chaining";
import onMsgChainSolved from "./chainSolved";
import onConfirmCards from "./confirmCards";
import onMsgDraw from "./draw";
import onDuelEvent from "./duelEvent";
import onMsgFieldDisabled from "./fieldDisabled";
import onMsgFilpSummoned from "./flipSummoned";
import onMsgFlipSummoning from "./flipSummoning";
import onMsgHandResult from "./handResult";
import onMsgHint from "./hint";
import onLpUpdate from "./lpUpdate";
import onMsgMove from "./move";
import onMsgNewPhase from "./newPhase";
import onMsgNewTurn from "./newTurn";
import onMsgPosChange from "./posChange";
import onMsgReloadField from "./reloadField";
import onMsgRockPaperScissors from "./rockPaperScissors";
import onMsgSelectBattleCmd from "./selectBattleCmd";
import onMsgSelectCard from "./selectCard";
import onMsgSelectChain from "./selectChain";
import onMsgSelectCounter from "./selectCounter";
import onMsgSelectEffectYn from "./selectEffectYn";
import onMsgSelectIdleCmd from "./selectIdleCmd";
import onMsgSelectOption from "./selectOption";
import onMsgSelectPlace from "./selectPlace";
import onMsgSelectPosition from "./selectPosition";
import onMsgSelectSum from "./selectSum";
import onMsgSelectTribute from "./selectTribute";
import onMsgSelectUnselectCard from "./selectUnselectCard";
import onMsgSelectYesNo from "./selectYesNo";
import onMsgSet from "./set";
import onMsgShuffleDeck from "./shuffleDeck";
import onMsgShuffleHandExtra from "./shuffleHandExtra";
import onMsgShuffleSetCard from "./shuffleSetCard";
import onMsgSibylName from "./sibylName";
import onMsgSortCard from "./sortCard";
import onMsgSpSummoned from "./spSummoned";
import onMsgSpSummoning from "./spSummoning";
import onMsgStart from "./start";
import onMsgSummoned from "./summoned";
import onMsgSummoning from "./summoning";
import onMsgSwap from "./swap";
import onMsgSwapGraveDeck from "./swapGraveDeck";
import onTagSwap from "./tagSwap";
import onMsgToss from "./toss";
import onUnimplemented from "./unimplemented";
import onMsgUpdateCounter from "./updateCounter";
import onMsgUpdateData from "./updateData";
import onMsgUpdateHp from "./updateHp";
import onMsgWait from "./wait";
import onMsgWin from "./win";

const ActiveList = [
  "select_idle_cmd",
  "select_place",
  "select_card",
  "select_chain",
  "select_effect_yn",
  "select_position",
  "select_option",
  "select_battle_cmd",
  "select_unselect_card",
  "select_yes_no",
  "select_tribute",
  "select_counter",
  "select_sum",
  "rock_paper_scissors",
  "sort_card",
  "announce",
];

const previousPrompt = new WeakMap<
  Container["conn"],
  {
    message: Extract<ygopro.YgoStocMsg, { msg: "stoc_game_msg" }>;
    placeHint?: string;
  }
>();

const matchKill = new WeakMap<Container["conn"], number>();

export default async function handleGameMsg(
  container: Container,
  message: Extract<ygopro.YgoStocMsg, { msg: "stoc_game_msg" }>,
): Promise<void> {
  const msg = message.stoc_game_msg;
  const { matStore: mat, placeStore } = container.context;
  if (msg.gameMsg === "retry") {
    const prompt = previousPrompt.get(container.conn);
    if (prompt && !container.conn.cancelled && !replayStore.isReplay) {
      if (prompt.message.stoc_game_msg.gameMsg === "select_place")
        mat.hint.nextPlaceHint = prompt.placeHint;
      await handleGameMsg(container, prompt.message);
    }
    return;
  }
  const active = ActiveList.includes(msg.gameMsg);
  const resetsField = ["start", "reload_field", "win"].includes(msg.gameMsg);
  const placeHint =
    msg.gameMsg === "select_place"
      ? mat.hint.nextPlaceHint ?? mat.hint.esSelectHint ?? ""
      : undefined;
  if (active) {
    previousPrompt.set(container.conn, { message, placeHint });
    mat.hint.nextPlaceHint = undefined;
    if (msg.gameMsg === "select_place") mat.hint.esSelectHint = undefined;
  } else if (placeStore.selectionHint === null || resetsField)
    previousPrompt.delete(container.conn);
  if (resetsField) mat.hint.nextPlaceHint = undefined;
  if (
    ["start", "reload_field", "win", "attack_disable", "new_turn"].includes(
      msg.gameMsg,
    )
  )
    mat.clearAttack();
  await mat.battlePresentation.beforeMessage(
    msg.gameMsg === "update_data",
    msg.gameMsg === "update_hp" &&
      !msg.hpSource &&
      msg.update_hp.type_ ===
        ygopro.StocGameMessage.MsgUpdateHp.ActionType.DAMAGE,
  );
  if (container.conn.cancelled) return;
  if (
    ["new_phase", "select_battle_cmd", "select_idle_cmd"].includes(msg.gameMsg)
  )
    mat.clearAttack();
  if (msg.duelEvent) {
    await onDuelEvent(container, msg.duelEvent);
    return;
  }
  if (
    active ||
    [
      "start",
      "new_turn",
      "new_phase",
      "move",
      "chaining",
      "win",
      "wait",
      "reload_field",
    ].includes(msg.gameMsg)
  )
    mat.clearPhaseCommands();
  if (placeStore.selectionHint !== null && (active || resetsField))
    placeStore.endPlaceSelection();
  if (!active && !["hint", "retry", "waiting"].includes(msg.gameMsg)) {
    container.context.matStore.stopClock();
  }

  if (active) {
    showWaiting(false);

    if (replayStore.isReplay || container.conn.isClosed()) return;
  }

  switch (msg.gameMsg) {
    case "match_kill":
      matchKill.set(container.conn, msg.code);
      break;
    case "reset_time":
      mat.timeLimits.set(msg.player, msg.time);
      break;
    case "tag_swap":
      onTagSwap(container, msg);
      break;
    case "show_hint":
      container.context.historyStore.putHint(container.context, 0, msg.text);
      break;
    case "ai_name": {
      const player = container.context.roomStore.getOpPlayer();
      if (player) player.name = msg.text;
      break;
    }
    case "missed_effect":
      container.context.historyStore.putHint(
        container.context,
        msg.location.controller,
        "错过发动时点",
        msg.code,
      );
      break;
    case "random_selected":
      for (const loc of msg.locations)
        container.context.historyStore.putHint(
          container.context,
          msg.player,
          "随机选中",
          container.context.cardStore.find(loc)?.code,
        );
      break;
    case "start": {
      matchKill.delete(container.conn);
      await onMsgStart(container, msg.start);

      break;
    }
    case "draw": {
      await onMsgDraw(container, msg.draw);

      break;
    }
    case "new_turn": {
      onMsgNewTurn(container, msg.new_turn);

      break;
    }
    case "new_phase": {
      await onMsgNewPhase(container, msg.new_phase);

      break;
    }
    case "hint": {
      await onMsgHint(container, msg.hint);

      break;
    }
    case "select_idle_cmd": {
      onMsgSelectIdleCmd(container, msg.select_idle_cmd);

      break;
    }
    case "select_place": {
      onMsgSelectPlace(container, msg.select_place, placeHint);

      break;
    }
    case "move": {
      await onMsgMove(container, msg.move);
      break;
    }
    case "select_card": {
      onMsgSelectCard(container, msg.select_card);

      break;
    }
    case "select_chain": {
      onMsgSelectChain(container, msg.select_chain);

      break;
    }
    case "select_effect_yn": {
      await onMsgSelectEffectYn(msg.select_effect_yn);

      break;
    }
    case "select_position": {
      await onMsgSelectPosition(msg.select_position);

      break;
    }
    case "select_option": {
      await onMsgSelectOption(container, msg.select_option);

      break;
    }
    case "shuffle_hand_extra": {
      await onMsgShuffleHandExtra(container, msg.shuffle_hand_extra);

      break;
    }
    case "select_battle_cmd": {
      onMsgSelectBattleCmd(container, msg.select_battle_cmd);

      break;
    }
    case "pos_change": {
      await onMsgPosChange(container, msg.pos_change);

      break;
    }
    case "select_unselect_card": {
      await onMsgSelectUnselectCard(container, msg.select_unselect_card);

      break;
    }
    case "select_yes_no": {
      await onMsgSelectYesNo(msg.select_yes_no);

      break;
    }
    case "update_hp": {
      await onMsgUpdateHp(container, msg.update_hp, msg.hpSource);

      break;
    }
    case "win": {
      const code = matchKill.get(container.conn);
      if (code && msg.win.win_player < 2)
        container.context.historyStore.putHint(
          container.context,
          msg.win.win_player,
          "赢得整场比赛",
          code,
        );
      matchKill.delete(container.conn);
      await onMsgWin(container, msg.win);

      break;
    }
    case "wait": {
      onMsgWait(container, msg.wait);

      break;
    }
    case "update_data": {
      await onMsgUpdateData(container, msg.update_data);

      break;
    }
    case "reload_field": {
      onMsgReloadField(container, msg.reload_field);

      break;
    }
    case "select_sum": {
      onMsgSelectSum(container, msg.select_sum);

      break;
    }
    case "select_tribute": {
      onMsgSelectTribute(container, msg.select_tribute);

      break;
    }
    case "update_counter": {
      onMsgUpdateCounter(container, msg.update_counter);

      break;
    }
    case "select_counter": {
      await onMsgSelectCounter(container, msg.select_counter);

      break;
    }
    case "sort_card": {
      await onMsgSortCard(msg.sort_card);

      break;
    }
    case "set": {
      onMsgSet(container, msg.set);

      break;
    }
    case "swap": {
      await onMsgSwap(container, msg.swap);

      break;
    }
    case "attack": {
      await onMsgAttack(container, msg.attack);

      break;
    }
    case "attack_disable": {
      onMsgAttackDisable(container, msg.attack_disable);

      break;
    }
    case "chaining": {
      await onMsgChaining(container, msg.chaining);
      break;
    }
    case "chain_solved": {
      await onMsgChainSolved(container, msg.chain_solved);

      break;
    }
    case "chain_end": {
      onMsgChainEnd(container, msg.chain_end);

      break;
    }
    case "summoning": {
      await onMsgSummoning(container, msg.summoning);

      break;
    }
    case "summoned": {
      onMsgSummoned(container, msg.summoned);

      break;
    }
    case "flip_summoning": {
      await onMsgFlipSummoning(container, msg.flip_summoning);

      break;
    }
    case "flip_summoned": {
      onMsgFilpSummoned(container, msg.flip_summoned);

      break;
    }
    case "sp_summoning": {
      await onMsgSpSummoning(container, msg.sp_summoning);

      break;
    }
    case "sp_summoned": {
      onMsgSpSummoned(container, msg.sp_summoned);

      break;
    }
    case "announce": {
      await onAnnounce(msg.announce);

      break;
    }
    case "lp_update": {
      onLpUpdate(container, msg.lp_update);

      break;
    }
    case "confirm_cards": {
      await onConfirmCards(container, msg.confirm_cards);
      break;
    }
    case "become_target": {
      onMsgBecomeTarget(container, msg.become_target);

      break;
    }
    case "toss": {
      await onMsgToss(container, msg.toss);

      break;
    }
    case "shuffle_set_card": {
      await onMsgShuffleSetCard(container, msg.shuffle_set_card);

      break;
    }
    case "field_disabled": {
      onMsgFieldDisabled(container, msg.field_disabled);

      break;
    }
    case "shuffle_deck": {
      await onMsgShuffleDeck(container, msg.shuffle_deck);

      break;
    }
    case "rock_paper_scissors": {
      await onMsgRockPaperScissors(msg.rock_paper_scissors);

      break;
    }
    case "hand_res": {
      onMsgHandResult(container, msg.hand_res);

      break;
    }
    case "swap_grave_deck": {
      await onMsgSwapGraveDeck(container, msg.swap_grave_deck);

      break;
    }
    case "sibyl_name": {
      onMsgSibylName(container, msg.sibyl_name);

      break;
    }
    case "unimplemented": {
      onUnimplemented(container, msg.unimplemented);

      break;
    }
    default: {
      break;
    }
  }
}
