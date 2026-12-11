interface BattleCard {
  location: ygopro.CardLocation;
  attack: number;
  defense: number;
  battleState: number;
}

/** 补充的决斗事件，由适配层直接交给对局服务处理。 */
export type DuelEvent =
  | {
      kind: "card-hint";
      location: ygopro.CardLocation;
      type: number;
      value: number;
    }
  | { kind: "player-hint"; player: number; type: number; value: number }
  | { kind: "chain-result"; index: number; result: "activation" | "effect" }
  | { kind: "chain-stage"; index: number; stage: "built" | "solving" }
  | { kind: "battle"; attacker: BattleCard; defender?: BattleCard }
  | { kind: "damage-step"; start: boolean };

/** Application messages shared by socket, replay, stores and player actions. */
export namespace ygopro {
  export enum HandType {
    UNKNOWN = 0,
    ROCK = 1,
    SCISSORS = 2,
    PAPER = 3,
  }

  export enum CardZone {
    DECK = 0,
    HAND = 1,
    MZONE = 2,
    SZONE = 3,
    GRAVE = 4,
    REMOVED = 5,
    EXTRA = 6,
    ONFIELD = 7,
    FZONE = 8,
    PZONE = 9,
    TZONE = 10,
    EMPTY = 11,
  }

  export enum CardPosition {
    FACEUP_ATTACK = 0,
    FACEDOWN_ATTACK = 1,
    FACEUP_DEFENSE = 2,
    FACEDOWN_DEFENSE = 3,
    FACEUP = 4,
    FACEDOWN = 5,
    ATTACK = 6,
    DEFENSE = 7,
  }

  export interface CardInfo {
    fieldOnly?: boolean;
    code: number;
    controller: number;
    location: CardZone;
    sequence: number;
  }

  export class CardLocation {
    controller: number;
    zone: CardZone;
    sequence: number;
    position: CardPosition;
    is_overlay: boolean;
    overlay_sequence: number;
    revealed?: boolean;
    constructor({
      controller = 0,
      zone = CardZone.DECK,
      sequence = 0,
      position = CardPosition.FACEUP_ATTACK,
      is_overlay = false,
      overlay_sequence = 0,
      revealed,
    }: Partial<CardLocation> = {}) {
      this.controller = controller;
      this.zone = zone;
      this.sequence = sequence;
      this.position = position;
      this.is_overlay = is_overlay;
      this.overlay_sequence = overlay_sequence;
      if (revealed) this.revealed = true;
    }
  }

  export type YgoCtosMsg =
    | {
        msg: "ctos_create_game";
        info: StocJoinGame;
        name: string;
        pass: string;
      }
    | { msg: "ctos_leave_game" | "ctos_request_field" }
    | { msg: "ctos_hs_kick"; pos: number }
    | { msg: "ctos_external_address"; ip: string; hostname: string }
    | { msg: "ctos_player_info"; ctos_player_info: CtosPlayerInfo }
    | { msg: "ctos_join_game"; ctos_join_game: CtosJoinGame }
    | { msg: "ctos_update_deck"; ctos_update_deck: CtosUpdateDeck }
    | { msg: "ctos_hs_ready"; ctos_hs_ready: CtosHsReady }
    | { msg: "ctos_hs_start"; ctos_hs_start: CtosHsStart }
    | { msg: "ctos_hs_not_ready"; ctos_hs_not_ready: CtosHsNotReady }
    | { msg: "ctos_hand_result"; ctos_hand_result: CtosHandResult }
    | { msg: "ctos_tp_result"; ctos_tp_result: CtosTpResult }
    | { msg: "ctos_time_confirm"; ctos_time_confirm: CtosTimeConfirm }
    | { msg: "ctos_response"; ctos_response: CtosGameMsgResponse }
    | { msg: "ctos_chat"; ctos_chat: CtosChat }
    | { msg: "ctos_surrender"; ctos_surrender: CtosSurrender }
    | { msg: "ctos_hs_to_observer"; ctos_hs_to_observer: CtosHsToObserver }
    | { msg: "ctos_hs_to_duel_list"; ctos_hs_to_duel_list: CtosHsToDuelList };

  export type YgoStocMsg =
    | { msg: "stoc_replay"; payload: Uint8Array }
    | { msg: "stoc_teammate_surrender" | "stoc_field_finish" }
    | { msg: "stoc_reserved"; opcode: number; payload: Uint8Array }
    | { msg: "stoc_join_game"; stoc_join_game: StocJoinGame }
    | { msg: "stoc_chat"; stoc_chat: StocChat }
    | { msg: "stoc_hs_player_enter"; stoc_hs_player_enter: StocHsPlayerEnter }
    | { msg: "stoc_type_change"; stoc_type_change: StocTypeChange }
    | {
        msg: "stoc_hs_player_change";
        stoc_hs_player_change: StocHsPlayerChange;
      }
    | { msg: "stoc_hs_watch_change"; stoc_hs_watch_change: StocHsWatchChange }
    | { msg: "stoc_select_hand"; stoc_select_hand: StocSelectHand }
    | { msg: "stoc_hand_result"; stoc_hand_result: StocHandResult }
    | { msg: "stoc_select_tp"; stoc_select_tp: StocSelectTp }
    | { msg: "stoc_deck_count"; stoc_deck_count: StocDeckCount }
    | { msg: "stoc_duel_start"; stoc_duel_start: StocDuelStart }
    | { msg: "stoc_game_msg"; stoc_game_msg: StocGameMessage }
    | { msg: "stoc_time_limit"; stoc_time_limit: StocTimeLimit }
    | { msg: "stoc_error_msg"; stoc_error_msg: StocErrorMsg }
    | { msg: "stoc_change_side"; stoc_change_side: StocChangeSide }
    | { msg: "stoc_waiting_side"; stoc_waiting_side: StocWaitingSide }
    | { msg: "stoc_duel_end"; stoc_duel_end: StocDuelEnd }
    | { msg: "none" };

  export interface CtosPlayerInfo {
    name: string;
  }

  export interface CtosJoinGame {
    version: number;
    gameid: number;
    passwd: string;
  }

  export interface CtosUpdateDeck {
    main: number[];
    extra: number[];
    side: number[];
  }

  export type CtosHsReady = Record<string, never>;

  export type CtosHsNotReady = Record<string, never>;

  export type CtosHsToObserver = Record<string, never>;

  export type CtosHsToDuelList = Record<string, never>;

  export type CtosHsStart = Record<string, never>;

  export interface CtosHandResult {
    hand: HandType;
  }

  export interface CtosTpResult {
    tp: CtosTpResult.TpType;
  }

  export namespace CtosTpResult {
    export enum TpType {
      UNKNOWN = 0,
      FIRST = 1,
      SECOND = 2,
    }
  }

  export type CtosTimeConfirm = Record<string, never>;

  export interface CtosChat {
    message: string;
  }

  export type CtosSurrender = Record<string, never>;

  export type CtosGameMsgResponse =
    | {
        gameMsgResponse: "select_idle_cmd";
        select_idle_cmd: CtosGameMsgResponse.SelectIdleCmdResponse;
      }
    | {
        gameMsgResponse: "select_place";
        select_place: CtosGameMsgResponse.SelectPlaceResponse;
      }
    | {
        gameMsgResponse: "select_multi";
        select_multi: CtosGameMsgResponse.SelectMultiResponse;
      }
    | {
        gameMsgResponse: "select_single";
        select_single: CtosGameMsgResponse.SelectSingleResponse;
      }
    | {
        gameMsgResponse: "select_effect_yn";
        select_effect_yn: CtosGameMsgResponse.SelectEffectYnResponse;
      }
    | {
        gameMsgResponse: "select_position";
        select_position: CtosGameMsgResponse.SelectPositionResponse;
      }
    | {
        gameMsgResponse: "select_option";
        select_option: CtosGameMsgResponse.SelectOptionResponse;
      }
    | {
        gameMsgResponse: "select_battle_cmd";
        select_battle_cmd: CtosGameMsgResponse.SelectBattleCmdResponse;
      }
    | {
        gameMsgResponse: "select_counter_response";
        select_counter_response: CtosGameMsgResponse.SelectCounterResponse;
      }
    | {
        gameMsgResponse: "sort_card";
        sort_card: CtosGameMsgResponse.SortCardResponse;
      };

  export namespace CtosGameMsgResponse {
    export interface SelectIdleCmdResponse {
      code: number;
    }

    export interface SelectPlaceResponse {
      player: number;
      zone: CardZone;
      sequence: number;
      places: CtosGameMsgResponse.SelectPlaceResponse.Place[];
    }

    export namespace SelectPlaceResponse {
      export interface Place {
        player: number;
        zone: CardZone;
        sequence: number;
      }
    }

    export interface SelectMultiResponse {
      selected_ptrs: number[];
    }

    export interface SelectSingleResponse {
      selected_ptr: number;
    }

    export interface SelectEffectYnResponse {
      selected: boolean;
    }

    export interface SelectPositionResponse {
      position: CardPosition;
    }

    export interface SelectOptionResponse {
      code: number;
    }

    export interface SelectBattleCmdResponse {
      selected_cmd: number;
    }

    export interface SelectCounterResponse {
      selected_count: number[];
    }

    export interface SortCardResponse {
      sorted_index: number[];
    }
  }

  export class StocJoinGame {
    lflist: number = 0;
    rule: number = 0;
    mode: number = 0;
    duel_rule: number = 0;
    no_check_deck: boolean = false;
    no_shuffle_deck: boolean = false;
    start_lp: number = 0;
    start_hand: number = 0;
    draw_count: number = 0;
    time_limit: number = 0;
    constructor(fields: Partial<StocJoinGame>) {
      Object.assign(this, fields);
    }
  }

  export interface StocChat {
    player: number;
    msg: string;
  }

  export interface StocErrorMsg {
    error_type: StocErrorMsg.ErrorType;
    error_code: number;
  }

  export namespace StocErrorMsg {
    export enum ErrorType {
      UNKNOWN = 0,
      JOINERROR = 1,
      DECKERROR = 2,
      SIDEERROR = 3,
      VERSIONERROR = 4,
    }
  }

  export interface StocHsPlayerEnter {
    name: string;
    pos: number;
  }

  export interface StocTypeChange {
    self_type: StocTypeChange.SelfType;
    is_host: boolean;
  }

  export namespace StocTypeChange {
    export enum SelfType {
      UNKNOWN = 0,
      PLAYER1 = 1,
      PLAYER2 = 2,
      PLAYER3 = 3,
      PLAYER4 = 4,
      PLAYER5 = 5,
      PLAYER6 = 6,
      OBSERVER = 100,
    }
  }

  export interface StocHsPlayerChange {
    state: StocHsPlayerChange.State;
    pos: number;
    moved_pos: number;
  }

  export namespace StocHsPlayerChange {
    export enum State {
      UNKNOWN = 0,
      MOVE = 1,
      READY = 2,
      NO_READY = 3,
      LEAVE = 4,
      TO_OBSERVER = 5,
    }
  }

  export interface StocHsWatchChange {
    count: number;
  }

  export type StocSelectHand = Record<string, never>;

  export interface StocHandResult {
    meResult: HandType;
    opResult: HandType;
  }

  export type StocSelectTp = Record<string, never>;

  export interface StocDeckCount {
    meMain: number;
    meExtra: number;
    meSide: number;
    opMain: number;
    opExtra: number;
    opSide: number;
  }

  export type StocChangeSide = Record<string, never>;

  export type StocWaitingSide = Record<string, never>;

  export type StocDuelStart = Record<string, never>;

  export type StocDuelEnd = Record<string, never>;

  export interface StocTimeLimit {
    player: number;
    left_time: number;
  }

  export type StocGameMessage = { duelEvent?: DuelEvent; hpSource?: "cost" } & (
    | { gameMsg: "reset_time"; player: number; time: number }
    | { gameMsg: "retry" }
    | { gameMsg: "refresh_deck"; player: number }
    | { gameMsg: "ai_name" | "show_hint"; text: string }
    | {
        gameMsg: "card_selected" | "random_selected";
        player: number;
        locations: CardLocation[];
      }
    | { gameMsg: "missed_effect"; code: number; location: CardLocation }
    | { gameMsg: "match_kill"; code: number }
    | {
        gameMsg: "tag_swap";
        player: number;
        deckCount: number;
        faceUpExtra: number;
        top: number;
        hand: number[];
        extra: number[];
      }
    | { gameMsg: "start"; start: StocGameMessage.MsgStart }
    | { gameMsg: "draw"; draw: StocGameMessage.MsgDraw }
    | { gameMsg: "new_turn"; new_turn: StocGameMessage.MsgNewTurn }
    | { gameMsg: "new_phase"; new_phase: StocGameMessage.MsgNewPhase }
    | { gameMsg: "hint"; hint: StocGameMessage.MsgHint }
    | {
        gameMsg: "select_idle_cmd";
        select_idle_cmd: StocGameMessage.MsgSelectIdleCmd;
      }
    | { gameMsg: "select_place"; select_place: StocGameMessage.MsgSelectPlace }
    | { gameMsg: "move"; move: StocGameMessage.MsgMove }
    | { gameMsg: "select_card"; select_card: StocGameMessage.MsgSelectCard }
    | { gameMsg: "select_chain"; select_chain: StocGameMessage.MsgSelectChain }
    | {
        gameMsg: "select_effect_yn";
        select_effect_yn: StocGameMessage.MsgSelectEffectYn;
      }
    | {
        gameMsg: "select_position";
        select_position: StocGameMessage.MsgSelectPosition;
      }
    | {
        gameMsg: "select_option";
        select_option: StocGameMessage.MsgSelectOption;
      }
    | {
        gameMsg: "shuffle_hand_extra";
        shuffle_hand_extra: StocGameMessage.MsgShuffleHandExtra;
      }
    | {
        gameMsg: "select_battle_cmd";
        select_battle_cmd: StocGameMessage.MsgSelectBattleCmd;
      }
    | { gameMsg: "pos_change"; pos_change: StocGameMessage.MsgPosChange }
    | {
        gameMsg: "select_unselect_card";
        select_unselect_card: StocGameMessage.MsgSelectUnselectCard;
      }
    | {
        gameMsg: "select_yes_no";
        select_yes_no: StocGameMessage.MsgSelectYesNo;
      }
    | { gameMsg: "update_hp"; update_hp: StocGameMessage.MsgUpdateHp }
    | { gameMsg: "win"; win: StocGameMessage.MsgWin }
    | { gameMsg: "wait"; wait: StocGameMessage.MsgWait }
    | {
        gameMsg: "unimplemented";
        unimplemented: StocGameMessage.MsgUnimplemented;
      }
    | { gameMsg: "update_data"; update_data: StocGameMessage.MsgUpdateData }
    | { gameMsg: "reload_field"; reload_field: StocGameMessage.MsgReloadField }
    | { gameMsg: "select_sum"; select_sum: StocGameMessage.MsgSelectSum }
    | {
        gameMsg: "select_tribute";
        select_tribute: StocGameMessage.MsgSelectTribute;
      }
    | {
        gameMsg: "update_counter";
        update_counter: StocGameMessage.MsgUpdateCounter;
      }
    | {
        gameMsg: "select_counter";
        select_counter: StocGameMessage.MsgSelectCounter;
      }
    | { gameMsg: "sort_card"; sort_card: StocGameMessage.MsgSortCard }
    | { gameMsg: "set"; set: StocGameMessage.MsgSet }
    | { gameMsg: "swap"; swap: StocGameMessage.MsgSwap }
    | { gameMsg: "summoning"; summoning: StocGameMessage.MsgSummoning }
    | { gameMsg: "summoned"; summoned: StocGameMessage.MsgSummoned }
    | {
        gameMsg: "flip_summoning";
        flip_summoning: StocGameMessage.MsgFlipSummoning;
      }
    | {
        gameMsg: "flip_summoned";
        flip_summoned: StocGameMessage.MsgFlipSummoned;
      }
    | { gameMsg: "sp_summoning"; sp_summoning: StocGameMessage.MsgSpSummoning }
    | { gameMsg: "sp_summoned"; sp_summoned: StocGameMessage.MsgSpSummoned }
    | { gameMsg: "chaining"; chaining: StocGameMessage.MsgChaining }
    | { gameMsg: "attack"; attack: StocGameMessage.MsgAttack }
    | {
        gameMsg: "attack_disable";
        attack_disable: StocGameMessage.MsgAttackDisabled;
      }
    | { gameMsg: "chain_solved"; chain_solved: StocGameMessage.MsgChainSolved }
    | { gameMsg: "chain_end"; chain_end: StocGameMessage.MsgChainEnd }
    | { gameMsg: "announce"; announce: StocGameMessage.MsgAnnounce }
    | { gameMsg: "lp_update"; lp_update: StocGameMessage.MsgLpUpdate }
    | {
        gameMsg: "confirm_cards";
        confirm_cards: StocGameMessage.MsgConfirmCards;
      }
    | {
        gameMsg: "become_target";
        become_target: StocGameMessage.MsgBecomeTarget;
      }
    | { gameMsg: "toss"; toss: StocGameMessage.MsgToss }
    | {
        gameMsg: "shuffle_set_card";
        shuffle_set_card: StocGameMessage.MsgShuffleSetCard;
      }
    | {
        gameMsg: "field_disabled";
        field_disabled: StocGameMessage.MsgFieldDisabled;
      }
    | { gameMsg: "shuffle_deck"; shuffle_deck: StocGameMessage.MsgShuffleDeck }
    | {
        gameMsg: "rock_paper_scissors";
        rock_paper_scissors: StocGameMessage.MsgRockPaperScissors;
      }
    | { gameMsg: "hand_res"; hand_res: StocGameMessage.MsgHandResult }
    | {
        gameMsg: "swap_grave_deck";
        swap_grave_deck: StocGameMessage.MsgSwapGraveDeck;
      }
    | { gameMsg: "sibyl_name"; sibyl_name: StocGameMessage.MsgSibylName }
    | { gameMsg: "none"; duelEvent: DuelEvent }
  );

  export namespace StocGameMessage {
    export interface MsgStart {
      observerSide?: number;
      duelRule?: number;
      playerType: StocGameMessage.MsgStart.PlayerType;
      life1: number;
      life2: number;
      deckSize1: number;
      deckSize2: number;
      extraSize1: number;
      extraSize2: number;
    }

    export namespace MsgStart {
      export enum PlayerType {
        UNKNOWN = 0,
        FirstStrike = 1,
        SecondStrike = 2,
        Observer = 3,
      }
    }

    export interface MsgDraw {
      player: number;
      count: number;
      cards: number[];
    }

    export interface MsgNewTurn {
      player: number;
    }

    export interface MsgNewPhase {
      phase_type: StocGameMessage.MsgNewPhase.PhaseType;
    }

    export namespace MsgNewPhase {
      export enum PhaseType {
        UNKNOWN = 0,
        DRAW = 1,
        STANDBY = 2,
        MAIN1 = 3,
        BATTLE_START = 4,
        BATTLE_STEP = 5,
        DAMAGE = 6,
        DAMAGE_GAL = 7,
        BATTLE = 8,
        MAIN2 = 9,
        END = 10,
      }
    }

    export interface MsgHint {
      /** Replay lookahead distinguishes a place-selection card ID from a string ID. */
      selectPlace?: boolean;
      hint_type: StocGameMessage.MsgHint.HintType;
      player: number;
      hint_data: number;
    }

    export namespace MsgHint {
      export enum HintType {
        UNKNOWN = 0,
        HINT_EVENT = 1,
        HINT_MESSAGE = 2,
        HINT_SELECTMSG = 3,
        HINT_OPSELECTED = 4,
        HINT_EFFECT = 5,
        HINT_RACE = 6,
        HINT_ATTRIB = 7,
        HINT_CODE = 8,
        HINT_NUMBER = 9,
        HINT_CARD = 10,
        HINT_ZONE = 11,
      }
    }

    export interface MsgSelectIdleCmd {
      player: number;
      idle_cmds: StocGameMessage.MsgSelectIdleCmd.IdleCmd[];
      enable_bp: boolean;
      enable_ep: boolean;
      enable_shuffle: boolean;
    }

    export namespace MsgSelectIdleCmd {
      export interface IdleCmd {
        idle_type: StocGameMessage.MsgSelectIdleCmd.IdleCmd.IdleType;
        idle_datas: StocGameMessage.MsgSelectIdleCmd.IdleCmd.IdleData[];
      }

      export namespace IdleCmd {
        export enum IdleType {
          UNKNOWN = 0,
          SUMMON = 1,
          SPSUMMON = 2,
          POS_CHANGE = 3,
          MSET = 4,
          SSET = 5,
          ACTIVATE = 6,
          TO_BP = 7,
          TO_EP = 8,
          SHUFFLE = 9,
        }

        export interface IdleData {
          card_info: CardInfo;
          effect_description: number;
          response: number;
        }
      }
    }

    export interface MsgSelectPlace {
      cancelable?: boolean;
      player: number;
      count: number;
      places: StocGameMessage.MsgSelectPlace.SelectAblePlace[];
    }

    export namespace MsgSelectPlace {
      export interface SelectAblePlace {
        controller: number;
        zone: CardZone;
        sequence: number;
      }
    }

    export interface MsgMove {
      code: number;
      from: CardLocation;
      to: CardLocation;
      reason: number;
    }

    export interface MsgSelectCard {
      player: number;
      cancelable: boolean;
      min: number;
      max: number;
      cards: StocGameMessage.MsgSelectCard.SelectAbleCard[];
    }

    export namespace MsgSelectCard {
      export interface SelectAbleCard {
        code: number;
        location: CardLocation;
        response: number;
        release_param: number;
      }
    }

    export interface MsgSelectChain {
      player: number;
      special_count: number;
      forced: boolean;
      hint0: number;
      hint1: number;
      chains: StocGameMessage.MsgSelectChain.Chain[];
    }

    export namespace MsgSelectChain {
      export enum ChainFlag {
        COMMON = 0,
        EDESC_OPERATION = 1,
        EDESC_RESET = 2,
      }

      export interface Chain {
        flag: StocGameMessage.MsgSelectChain.ChainFlag;
        code: number;
        location: CardLocation;
        effect_description: number;
        response: number;
        forced?: boolean;
      }
    }

    export interface MsgSelectEffectYn {
      player: number;
      code: number;
      location: CardLocation;
      effect_description: number;
    }

    export interface MsgSelectPosition {
      player: number;
      code: number;
      positions: StocGameMessage.MsgSelectPosition.SelectAblePosition[];
    }

    export namespace MsgSelectPosition {
      export interface SelectAblePosition {
        position: CardPosition;
      }
    }

    export interface MsgSelectOption {
      player: number;
      options: StocGameMessage.MsgSelectOption.Option[];
    }

    export namespace MsgSelectOption {
      export interface Option {
        code: number;
        response: number;
      }
    }

    export interface MsgShuffleHandExtra {
      player: number;
      zone: CardZone;
      cards: number[];
    }

    export interface MsgShuffleSetCard {
      zone: CardZone;
      from_locations: CardLocation[];
      overlay_locations: CardLocation[];
    }

    export interface MsgSelectBattleCmd {
      player: number;
      battle_cmds: StocGameMessage.MsgSelectBattleCmd.BattleCmd[];
      enable_m2: boolean;
      enable_ep: boolean;
    }

    export namespace MsgSelectBattleCmd {
      export interface BattleCmd {
        battle_type: StocGameMessage.MsgSelectBattleCmd.BattleCmd.BattleType;
        battle_datas: StocGameMessage.MsgSelectBattleCmd.BattleCmd.BattleData[];
      }

      export namespace BattleCmd {
        export enum BattleType {
          UNKNOWN = 0,
          ACTIVATE = 1,
          ATTACK = 2,
        }

        export interface BattleData {
          card_info: CardInfo;
          effect_description: number;
          direct_attackable: boolean;
          response: number;
        }
      }
    }

    export interface MsgPosChange {
      card_info: CardInfo;
      pre_position: CardPosition;
      cur_position: CardPosition;
    }

    export interface MsgSelectUnselectCard {
      player: number;
      finishable: boolean;
      cancelable: boolean;
      min: number;
      max: number;
      selectable_cards: StocGameMessage.MsgSelectUnselectCard.Info[];
      selected_cards: StocGameMessage.MsgSelectUnselectCard.Info[];
    }

    export namespace MsgSelectUnselectCard {
      export interface Info {
        code: number;
        location: CardLocation;
        response: number;
      }
    }

    export interface MsgSelectTribute {
      player: number;
      cancelable: boolean;
      min: number;
      max: number;
      selectable_cards: StocGameMessage.MsgSelectTribute.Info[];
    }

    export namespace MsgSelectTribute {
      export interface Info {
        code: number;
        location: CardLocation;
        level: number;
        response: number;
      }
    }

    export interface MsgSelectSum {
      overflow: number;
      player: number;
      level_sum: number;
      min: number;
      max: number;
      must_select_cards: StocGameMessage.MsgSelectSum.Info[];
      selectable_cards: StocGameMessage.MsgSelectSum.Info[];
    }

    export namespace MsgSelectSum {
      export interface Info {
        code: number;
        location: CardLocation;
        level1: number;
        level2: number;
        response: number;
      }
    }

    export interface MsgSelectYesNo {
      player: number;
      effect_description: number;
    }

    export interface MsgUpdateHp {
      player: number;
      type_: StocGameMessage.MsgUpdateHp.ActionType;
      value: number;
    }

    export namespace MsgUpdateHp {
      export enum ActionType {
        UNKNOWN = 0,
        DAMAGE = 1,
        RECOVER = 2,
      }
    }

    export interface MsgWin {
      win_player: number;
      reason: number;
    }

    export type MsgWait = Record<string, never>;

    export interface MsgUnimplemented {
      command: number;
      payload?: Uint8Array;
    }

    export interface MsgUpdateData {
      player: number;
      zone: CardZone;
      actions: StocGameMessage.MsgUpdateData.Action[];
    }

    export namespace MsgUpdateData {
      export class Action {
        code: number = 0;
        location?: CardLocation;
        alias: number = 0;
        type_: number = 0;
        level: number = 0;
        rank: number = 0;
        attribute: number = 0;
        race: number = 0;
        attack: number = 0;
        defense: number = 0;
        base_attack: number = 0;
        base_defense: number = 0;
        reason: number = 0;
        reason_card: number = 0;
        equip_card?: CardLocation;
        target_cards: CardLocation[] = [];
        overlay_cards: number[] = [];
        counters: Map<number, number> = new Map<number, number>();
        owner: number = 0;
        status: number = 0;
        lscale: number = 0;
        rscale: number = 0;
        link: number = 0;
        clear?: boolean;
        queryFlags?: number;
        updatesPosition?: boolean;
        linkMarkers?: number;
        relationUpdate?: {
          kind: "equip" | "unequip" | "target" | "cancel-target";
          target?: CardLocation;
        };
        constructor(fields: Partial<Action>) {
          Object.assign(this, fields);
        }
      }
    }

    export interface MsgUpdateCounter {
      counter_type: number;
      location: CardLocation;
      action_type: StocGameMessage.MsgUpdateCounter.ActionType;
      count: number;
    }

    export namespace MsgUpdateCounter {
      export enum ActionType {
        UNKNOWN = 0,
        ADD = 1,
        REMOVE = 2,
      }
    }

    export interface MsgSelectCounter {
      player: number;
      counter_type: number;
      min: number;
      options: StocGameMessage.MsgSelectCounter.Info[];
    }

    export namespace MsgSelectCounter {
      export interface Info {
        code: number;
        location: CardLocation;
        counter_count: number;
      }
    }

    export interface MsgSortCard {
      player: number;
      options: StocGameMessage.MsgSortCard.Info[];
    }

    export namespace MsgSortCard {
      export interface Info {
        code: number;
        location: CardLocation;
        response: number;
      }
    }

    export interface MsgSet {
      code: number;
      location: CardLocation;
    }

    export interface MsgSwap {
      code1: number;
      location1?: CardLocation;
      code2: number;
      location2?: CardLocation;
    }

    export interface MsgSummoning {
      code: number;
      location: CardLocation;
    }

    export type MsgSummoned = Record<string, never>;

    export interface MsgFlipSummoning {
      code: number;
      location: CardLocation;
    }

    export type MsgFlipSummoned = Record<string, never>;

    export interface MsgSpSummoning {
      code: number;
      location: CardLocation;
    }

    export type MsgSpSummoned = Record<string, never>;

    export interface MsgChaining {
      trigger?: CardLocation;
      description?: number;
      index?: number;
      code: number;
      location: CardLocation;
    }

    export interface MsgChainSolved {
      solved_index: number;
    }

    export type MsgChainEnd = Record<string, never>;

    export interface MsgAttack {
      direct_attack: boolean;
      attacker_location: CardLocation;
      target_location?: CardLocation;
    }

    export type MsgAttackDisabled = Record<string, never>;

    export interface MsgAnnounce {
      player: number;
      announce_type: StocGameMessage.MsgAnnounce.AnnounceType;
      min: number;
      options: StocGameMessage.MsgAnnounce.Option[];
    }

    export namespace MsgAnnounce {
      export enum AnnounceType {
        UNKNOWN = 0,
        RACE = 1,
        Attribute = 2,
        Card = 3,
        Number = 4,
      }

      export interface Option {
        code: number;
        response: number;
      }
    }

    export interface MsgLpUpdate {
      player: number;
      new_lp: number;
    }

    export interface MsgConfirmCards {
      player: number;
      cards: CardInfo[];
      is_decktop?: boolean;
      extraTop?: boolean;
      skipPanel?: boolean;
    }

    export interface MsgBecomeTarget {
      locations: CardLocation[];
    }

    export interface MsgToss {
      player: number;
      toss_type: StocGameMessage.MsgToss.TossType;
      res: number[];
    }

    export namespace MsgToss {
      export enum TossType {
        UNKNOWN = 0,
        COIN = 1,
        DICE = 2,
      }
    }

    export interface MsgFieldDisabled {
      actions: StocGameMessage.MsgFieldDisabled.Action[];
    }

    export namespace MsgFieldDisabled {
      export interface Action {
        controller: number;
        zone: CardZone;
        sequence: number;
        disabled: boolean;
      }
    }

    export interface MsgShuffleDeck {
      player: number;
      deckOperation?:
        | { kind: "reverse" }
        | { kind: "top"; offset: number; code: number; faceup: boolean };
    }

    export interface MsgRockPaperScissors {
      player: number;
    }

    export interface MsgHandResult {
      result1: number;
      result2: number;
    }

    export interface MsgSwapGraveDeck {
      player: number;
    }

    export interface MsgSibylName {
      name_0: string;
      name_0_tag: string;
      name_0_c: string;
      name_1: string;
      name_1_tag: string;
      name_1_c: string;
    }

    export interface MsgReloadField {
      duel_rule: number;
      actions: StocGameMessage.MsgReloadField.Action[];
    }

    export namespace MsgReloadField {
      export interface ZoneAction {
        zone: CardZone;
        sequence: number;
        position: number;
        overlay_count: number;
      }

      export interface ChainAction {
        index: number;
        chain_code: number;
        location: CardLocation;
        triggering_controller: number;
        triggering_location: number;
        triggering_sequence: number;
        effect_description: number;
      }

      export interface Action {
        player: number;
        lp: number;
        zone_actions: StocGameMessage.MsgReloadField.ZoneAction[];
        chain_actions: StocGameMessage.MsgReloadField.ChainAction[];
      }
    }
  }
}
