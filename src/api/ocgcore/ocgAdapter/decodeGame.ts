import * as wire from "ygopro-msg-encode";

import { validateGameFrame } from "../coreMessages";
import { ygopro } from "../protocol";
import decodeReplayNames from "./decodeReplayNames";
import { decodeHand } from "./handType";
import {
  numberToCardPosition,
  numberToCardZone,
  numberToChainFlag,
} from "./util";

import G = ygopro.StocGameMessage;

interface WireLocation {
  controller: number;
  location: number;
  sequence: number;
  position?: number;
  subsequence?: number;
  reveal?: boolean;
}

export function cardLocation(card: WireLocation): ygopro.CardLocation {
  const overlay = (card.location & 0x80) !== 0;
  return new ygopro.CardLocation({
    controller: card.controller,
    zone: numberToCardZone(card.location & ~0x80),
    sequence: card.sequence,
    is_overlay: overlay,
    overlay_sequence: overlay
      ? (card.subsequence ?? card.position ?? 0) | (card.reveal ? 0x80 : 0)
      : undefined,
    ...(!overlay &&
    (card.reveal || (card.position ?? card.subsequence ?? 0) & 0x80)
      ? { revealed: true }
      : {}),
    position: overlay
      ? undefined
      : numberToCardPosition(card.position ?? card.subsequence ?? 0),
  });
}

export function chainCardLocation(chain: wire.YGOProMsgReloadField_ChainInfo) {
  return cardLocation({
    controller: chain.chainCardController,
    location: chain.chainCardLocation,
    sequence: chain.chainCardSequence,
    subsequence: chain.chainCardSubsequence,
  });
}

function cardInfo(
  card: WireLocation & { code: number; fieldOnly?: boolean },
): ygopro.CardInfo {
  return {
    code: card.code,
    ...(card.fieldOnly ? { fieldOnly: true } : {}),
    controller: card.controller,
    location: numberToCardZone(card.location) ?? ygopro.CardZone.DECK,
    sequence: card.sequence,
  };
}

function packedLocation(card?: wire.CardQuery_CardLocation) {
  return card
    ? card.controller |
        (card.location << 8) |
        (card.sequence << 16) |
        (card.position << 24)
    : -1;
}

export function queryAction(card: wire.CardQuery): G.MsgUpdateData.Action {
  if (!card.flags) return new G.MsgUpdateData.Action({ clear: true });
  return new G.MsgUpdateData.Action({
    code: card.code ?? -1,
    location:
      card.controller === undefined
        ? undefined
        : cardLocation({
            controller: card.controller,
            location: card.location ?? 0,
            sequence: card.sequence ?? 0,
            position: card.position,
            reveal: card.reveal,
          }),
    alias: card.alias ?? -1,
    type_: card.type ?? -1,
    level: card.level ?? -1,
    rank: card.rank ?? -1,
    attribute: card.attribute ?? -1,
    race: card.race ?? -1,
    attack: card.attack ?? -1,
    defense: card.defense ?? -1,
    base_attack: card.baseAttack ?? -1,
    base_defense: card.baseDefense ?? -1,
    reason: card.reason ?? -1,
    reason_card: packedLocation(card.reasonCard),
    equip_card: card.equipCard?.location
      ? cardLocation(card.equipCard)
      : undefined,
    target_cards: card.targetCards?.map(cardLocation) ?? [],
    overlay_cards: card.overlayCards ?? [],
    counters: new Map(card.counters?.map(({ type, count }) => [type, count])),
    owner: card.owner ?? -1,
    status: card.status ?? -1,
    lscale: card.lscale ?? -1,
    rscale: card.rscale ?? -1,
    link: card.link ?? -1,
    queryFlags: card.flags,
    updatesPosition: (card.flags & 2) !== 0,
    linkMarkers: card.linkMarker,
  });
}

function queryUpdate(
  player: number,
  location: number,
  cards: wire.CardQuery[],
  firstSequence = 0,
) {
  const zone = numberToCardZone(location);
  return {
    player,
    zone: zone ?? ygopro.CardZone.DECK,
    actions: cards.flatMap((card, index) => {
      // 四字节占位表示没有本次更新，八字节 flags=0 才是清除空位。
      if (card.queryLength === 4) return [];
      const action = queryAction(card);
      action.location ??= new ygopro.CardLocation({});
      action.location.controller = player;
      if (zone !== undefined) action.location.zone = zone;
      action.location.sequence = firstSequence + index;
      return [action];
    }),
  };
}

const decoders = new Map<number, (data: Uint8Array) => G>();
function register<T extends { new (): wire.YGOProMsgBase; identifier: number }>(
  Type: T,
  convert: (message: InstanceType<T>) => G,
) {
  decoders.set(Type.identifier, (data) =>
    convert(new Type().fromPayload(data) as InstanceType<T>),
  );
}

register(wire.YGOProMsgStart, (m) => ({
  gameMsg: "start",
  start: {
    duelRule: m.duelRule,
    observerSide: m.playerType & 0xf0 ? m.playerType & 1 : undefined,
    playerType:
      m.playerType & 0xf0
        ? G.MsgStart.PlayerType.Observer
        : m.playerType & 0xf
        ? G.MsgStart.PlayerType.SecondStrike
        : G.MsgStart.PlayerType.FirstStrike,
    life1: m.startLp0,
    life2: m.startLp1,
    deckSize1: m.player0.deckCount,
    extraSize1: m.player0.extraCount,
    deckSize2: m.player1.deckCount,
    extraSize2: m.player1.extraCount,
  },
}));
register(wire.YGOProMsgUpdateData, (m) => ({
  gameMsg: "update_data",
  update_data: queryUpdate(m.player, m.location, m.cards),
}));
register(wire.YGOProMsgUpdateCard, (m) => ({
  gameMsg: "update_data",
  update_data: queryUpdate(m.controller, m.location, [m.card], m.sequence),
}));
register(wire.YGOProMsgMove, (m) => ({
  gameMsg: "move",
  move: {
    code: m.code,
    from: cardLocation(m.previous),
    to: cardLocation(m.current),
    reason: m.reason,
  },
}));
register(wire.YGOProMsgPosChange, (m) => ({
  gameMsg: "pos_change",
  pos_change: {
    card_info: cardInfo({ ...m.card, code: m.code }),
    pre_position: numberToCardPosition(m.previousPosition),
    cur_position: numberToCardPosition(m.currentPosition),
  },
}));
register(wire.YGOProMsgSet, (m) => ({
  gameMsg: "set",
  set: { code: m.code, location: cardLocation(m) },
}));
register(wire.YGOProMsgSwap, (m) => ({
  gameMsg: "swap",
  swap: {
    code1: m.code1,
    location1: cardLocation(m.card1),
    code2: m.code2,
    location2: cardLocation(m.card2),
  },
}));
register(wire.YGOProMsgSummoning, (m) => ({
  gameMsg: "summoning",
  summoning: { code: m.code, location: cardLocation(m) },
}));
register(wire.YGOProMsgSpSummoning, (m) => ({
  gameMsg: "sp_summoning",
  sp_summoning: {
    code: m.code,
    location: cardLocation(m),
  },
}));
register(wire.YGOProMsgFlipSummoning, (m) => ({
  gameMsg: "flip_summoning",
  flip_summoning: {
    code: m.code,
    location: cardLocation(m),
  },
}));
register(wire.YGOProMsgSummoned, () => ({ gameMsg: "summoned", summoned: {} }));
register(wire.YGOProMsgSpSummoned, () => ({
  gameMsg: "sp_summoned",
  sp_summoned: {},
}));
register(wire.YGOProMsgFlipSummoned, () => ({
  gameMsg: "flip_summoned",
  flip_summoned: {},
}));
register(wire.YGOProMsgChaining, (m) => ({
  gameMsg: "chaining",
  chaining: {
    code: m.code,
    location: cardLocation(m),
    trigger: cardLocation(m.chainCardLocation),
    description: m.desc,
    index: m.chainCount,
  },
}));
register(wire.YGOProMsgChained, (m) => ({
  gameMsg: "none",
  duelEvent: { kind: "chain-stage", index: m.chainCount, stage: "built" },
}));
register(wire.YGOProMsgChainSolving, (m) => ({
  gameMsg: "none",
  duelEvent: { kind: "chain-stage", index: m.chainCount, stage: "solving" },
}));
register(wire.YGOProMsgChainSolved, (m) => ({
  gameMsg: "chain_solved",
  chain_solved: { solved_index: m.chainCount },
}));
register(wire.YGOProMsgChainEnd, () => ({
  gameMsg: "chain_end",
  chain_end: {},
}));
register(wire.YGOProMsgAttackDisabled, () => ({
  gameMsg: "attack_disable",
  attack_disable: {},
}));
register(wire.YGOProMsgLpUpdate, (m) => ({
  gameMsg: "lp_update",
  lp_update: { player: m.player, new_lp: m.lp },
}));
register(wire.YGOProMsgShuffleDeck, (m) => ({
  gameMsg: "shuffle_deck",
  shuffle_deck: { player: m.player },
}));
register(wire.YGOProMsgSwapGraveDeck, (m) => ({
  gameMsg: "swap_grave_deck",
  swap_grave_deck: { player: m.player },
}));
register(wire.YGOProMsgRockPaperScissors, (m) => ({
  gameMsg: "rock_paper_scissors",
  rock_paper_scissors: { player: m.player },
}));
register(wire.YGOProMsgBecomeTarget, (m) => ({
  gameMsg: "become_target",
  become_target: {
    locations: m.targets.map((value) =>
      cardLocation({
        controller: value & 0xff,
        location: (value >>> 8) & 0xff,
        sequence: (value >>> 16) & 0xff,
        position: value >>> 24,
      }),
    ),
  },
}));
register(wire.YGOProMsgDraw, (m) => ({
  gameMsg: "draw",
  draw: { player: m.player, count: m.count, cards: m.cards },
}));
register(wire.YGOProMsgNewTurn, (m) => ({
  gameMsg: "new_turn",
  new_turn: { player: m.player },
}));
register(wire.YGOProMsgNewPhase, (m) => ({
  gameMsg: "new_phase",
  new_phase: {
    phase_type:
      m.phase && m.phase <= 0x200 && (m.phase & (m.phase - 1)) === 0
        ? Math.log2(m.phase) + 1
        : G.MsgNewPhase.PhaseType.UNKNOWN,
  },
}));
register(wire.YGOProMsgHint, (m) => ({
  gameMsg: "hint",
  hint: {
    player: m.player,
    hint_type: m.type <= 11 ? m.type : G.MsgHint.HintType.UNKNOWN,
    hint_data: m.desc,
  },
}));
register(wire.YGOProMsgCardHint, (m) => ({
  gameMsg: "none",
  duelEvent: {
    kind: "card-hint",
    location: cardLocation(m),
    type: m.type,
    value: m.value,
  },
}));
register(wire.YGOProMsgPlayerHint, (m) => ({
  gameMsg: "none",
  duelEvent: {
    kind: "player-hint",
    player: m.player,
    type: m.type,
    value: m.value,
  },
}));
register(wire.YGOProMsgChainNegated, (m) => ({
  gameMsg: "none",
  duelEvent: {
    kind: "chain-result",
    index: m.chainCount,
    result: "activation",
  },
}));
register(wire.YGOProMsgChainDisabled, (m) => ({
  gameMsg: "none",
  duelEvent: { kind: "chain-result", index: m.chainCount, result: "effect" },
}));
register(wire.YGOProMsgSelectYesNo, (m) => ({
  gameMsg: "select_yes_no",
  select_yes_no: {
    player: m.player,
    effect_description: m.desc,
  },
}));
register(wire.YGOProMsgSelectEffectYn, (m) => ({
  gameMsg: "select_effect_yn",
  select_effect_yn: {
    player: m.player,
    code: m.code,
    location: cardLocation(m),
    effect_description: m.desc,
  },
}));
register(wire.YGOProMsgSelectOption, (m) => ({
  gameMsg: "select_option",
  select_option: {
    player: m.player,
    options: m.options.map((code, response) => ({ code, response })),
  },
}));
register(wire.YGOProMsgSelectCard, (m) => ({
  gameMsg: "select_card",
  select_card: {
    player: m.player,
    cancelable: !!m.cancelable,
    min: m.min,
    max: m.max,
    cards: m.cards.map((card, response) => ({
      release_param: 0,
      code: card.code,
      location: cardLocation(card),
      response,
    })),
  },
}));
register(wire.YGOProMsgSelectUnselectCard, (m) => ({
  gameMsg: "select_unselect_card",
  select_unselect_card: {
    player: m.player,
    cancelable: !!m.cancelable,
    finishable: !!m.finishable,
    min: m.min,
    max: m.max,
    selectable_cards: m.selectableCards.map((card, response) => ({
      code: card.code,
      location: cardLocation(card),
      response,
    })),
    selected_cards: m.unselectableCards.map((card, index) => ({
      code: card.code,
      location: cardLocation(card),
      response: m.selectableCards.length + index,
    })),
  },
}));
register(wire.YGOProMsgSelectTribute, (m) => ({
  gameMsg: "select_tribute",
  select_tribute: {
    player: m.player,
    cancelable: !!m.cancelable,
    min: m.min,
    max: m.max,
    selectable_cards: m.cards.map((card, response) => ({
      code: card.code,
      location: cardLocation(card),
      level: card.releaseParam,
      response,
    })),
  },
}));
register(wire.YGOProMsgSelectChain, (m) => ({
  gameMsg: "select_chain",
  select_chain: {
    player: m.player,
    special_count: m.specialCount,
    forced: m.chains.some((chain) => chain.forced > 0),
    hint0: m.hint0,
    hint1: m.hint1,
    chains: m.chains.map((chain, response) => ({
      forced: chain.forced > 0,
      flag: numberToChainFlag(chain.edesc),
      code: chain.code >>> 0,
      location: cardLocation(chain),
      effect_description: chain.desc,
      response,
    })),
  },
}));
register(wire.YGOProMsgSelectPosition, (m) => ({
  gameMsg: "select_position",
  select_position: {
    player: m.player,
    code: m.code,
    positions: [1, 2, 4, 8]
      .filter((position) => m.positions & position)
      .map((position) => ({
        position: numberToCardPosition(position),
      })),
  },
}));
for (const Type of [wire.YGOProMsgSelectPlace, wire.YGOProMsgSelectDisField])
  register(Type, (m) => ({
    gameMsg: "select_place",
    select_place: {
      player: m.player,
      count: m.count || 1,
      cancelable: m.count === 0 || undefined,
      places: m
        .getSelectablePlaces()
        .filter((p) => p.location !== 4 || p.sequence < 7)
        .map((place) => ({
          controller: place.player,
          zone: numberToCardZone(place.location) ?? ygopro.CardZone.DECK,
          sequence: place.sequence,
        })),
    },
  }));
register(wire.YGOProMsgSelectIdleCmd, (m) => {
  const groups = [
    m.summonableCards,
    m.spSummonableCards,
    m.reposableCards,
    m.msetableCards,
    m.ssetableCards,
    m.activatableCards,
  ];
  const types = [
    G.MsgSelectIdleCmd.IdleCmd.IdleType.SUMMON,
    G.MsgSelectIdleCmd.IdleCmd.IdleType.SPSUMMON,
    G.MsgSelectIdleCmd.IdleCmd.IdleType.POS_CHANGE,
    G.MsgSelectIdleCmd.IdleCmd.IdleType.MSET,
    G.MsgSelectIdleCmd.IdleCmd.IdleType.SSET,
    G.MsgSelectIdleCmd.IdleCmd.IdleType.ACTIVATE,
  ];
  return {
    gameMsg: "select_idle_cmd",
    select_idle_cmd: {
      player: m.player,
      enable_bp: m.canBp === 1,
      enable_ep: m.canEp === 1,
      enable_shuffle: m.canShuffle === 1,
      idle_cmds: groups.map((cards, type) => ({
        idle_type: types[type],
        idle_datas: cards.map((card, index) => ({
          card_info: cardInfo({
            ...card,
            code: card.code & 0x7fffffff,
            fieldOnly: card.code < 0,
          }),
          effect_description:
            "desc" in card && typeof card.desc === "number" ? card.desc : 0,
          response: (index << 16) + type,
        })),
      })),
    },
  };
});
register(wire.YGOProMsgSelectBattleCmd, (m) => ({
  gameMsg: "select_battle_cmd",
  select_battle_cmd: {
    player: m.player,
    enable_m2: m.canM2 === 1,
    enable_ep: m.canEp === 1,
    battle_cmds: [
      {
        battle_type: G.MsgSelectBattleCmd.BattleCmd.BattleType.ACTIVATE,
        battle_datas: m.activatableCards.map((card, index) => ({
          direct_attackable: false,
          card_info: cardInfo({
            ...card,
            code: card.code & 0x7fffffff,
            fieldOnly: card.code < 0,
          }),
          effect_description: card.desc,
          response: index << 16,
        })),
      },
      {
        battle_type: G.MsgSelectBattleCmd.BattleCmd.BattleType.ATTACK,
        battle_datas: m.attackableCards.map((card, index) => ({
          effect_description: 0,
          card_info: cardInfo(card),
          direct_attackable: card.directAttack === 1,
          response: (index << 16) + 1,
        })),
      },
    ],
  },
}));
register(wire.YGOProMsgSelectSum, (m) => {
  const convert = (
    card: wire.YGOProMsgSelectSum_CardInfo,
    response: number,
  ) => {
    const param = card.opParam;
    const level1 = param & 0x80000000 ? param & 0x7fffffff : param & 0xffff;
    const level2 = param & 0x80000000 ? level1 : param >> 16 || level1;
    return {
      code: card.code,
      location: cardLocation(card),
      level1,
      level2,
      response,
    };
  };
  return {
    gameMsg: "select_sum",
    select_sum: {
      overflow: m.mode,
      player: m.player,
      level_sum: m.sumVal,
      min: m.min,
      max: m.max,
      must_select_cards: m.mustSelectCards.map(convert),
      selectable_cards: m.cards.map(convert),
    },
  };
});
register(wire.YGOProMsgSelectCounter, (m) => ({
  gameMsg: "select_counter",
  select_counter: {
    player: m.player,
    counter_type: m.counterType,
    min: m.counterCount,
    options: m.cards.map((card) => ({
      code: card.code,
      location: cardLocation(card),
      counter_count: card.counterCount,
    })),
  },
}));
register(wire.YGOProMsgSortCard, (m) => ({
  gameMsg: "sort_card",
  sort_card: {
    player: m.player,
    options: m.cards.map((card, response) => ({
      code: card.code,
      location: cardLocation(card),
      response,
    })),
  },
}));
register(wire.YGOProMsgDamage, (m) => ({
  gameMsg: "update_hp",
  update_hp: {
    player: m.player,
    value: m.value,
    type_: G.MsgUpdateHp.ActionType.DAMAGE,
  },
}));
register(wire.YGOProMsgPayLpCost, (m) => ({
  gameMsg: "update_hp",
  hpSource: "cost",
  update_hp: {
    player: m.player,
    value: m.cost,
    type_: G.MsgUpdateHp.ActionType.DAMAGE,
  },
}));
register(wire.YGOProMsgRecover, (m) => ({
  gameMsg: "update_hp",
  update_hp: {
    player: m.player,
    value: m.value,
    type_: G.MsgUpdateHp.ActionType.RECOVER,
  },
}));
register(wire.YGOProMsgWin, (m) => ({
  gameMsg: "win",
  win: { win_player: m.player, reason: m.type },
}));
register(wire.YGOProMsgResetTime, (m) => ({
  gameMsg: "reset_time",
  player: m.player,
  time: m.time,
}));
register(wire.YGOProMsgMissedEffect, (m) => ({
  gameMsg: "missed_effect",
  code: m.code,
  location: cardLocation(m),
}));
register(wire.YGOProMsgMatchKill, (m) => ({
  gameMsg: "match_kill",
  code: m.code,
}));
register(wire.YGOProMsgTagSwap, (m) => ({
  gameMsg: "tag_swap",
  player: m.player,
  deckCount: m.mzoneCount,
  faceUpExtra: m.pzoneCount,
  top: m.topCode,
  hand: m.handCards,
  extra: m.extraCards,
}));
register(wire.YGOProMsgWaiting, () => ({ gameMsg: "wait", wait: {} }));
register(wire.YGOProMsgAttack, (m) => ({
  gameMsg: "attack",
  attack: {
    attacker_location: cardLocation(m.attacker),
    target_location: m.defender.location ? cardLocation(m.defender) : undefined,
    direct_attack: !m.defender.location,
  },
}));
register(wire.YGOProMsgBattle, (m) => ({
  gameMsg: "none",
  duelEvent: {
    kind: "battle",
    attacker: {
      location: cardLocation(m.attacker.location),
      attack: m.attacker.atk,
      defense: m.attacker.def,
      battleState: m.attackerBattleState,
    },
    defender: m.defender.location.location
      ? {
          location: cardLocation(m.defender.location),
          attack: m.defender.atk,
          defense: m.defender.def,
          battleState: m.defenderBattleState,
        }
      : undefined,
  },
}));
register(wire.YGOProMsgDamageStepStart, () => ({
  gameMsg: "none",
  duelEvent: { kind: "damage-step", start: true },
}));
register(wire.YGOProMsgDamageStepEnd, () => ({
  gameMsg: "none",
  duelEvent: { kind: "damage-step", start: false },
}));
for (const Type of [wire.YGOProMsgAddCounter, wire.YGOProMsgRemoveCounter])
  register(Type, (m) => ({
    gameMsg: "update_counter",
    update_counter: {
      counter_type: m.counterType,
      location: cardLocation(m),
      count: m.count,
      action_type:
        m.identifier === 101
          ? G.MsgUpdateCounter.ActionType.ADD
          : G.MsgUpdateCounter.ActionType.REMOVE,
    },
  }));
for (const Type of [wire.YGOProMsgShuffleHand, wire.YGOProMsgShuffleExtra])
  register(Type, (m) => ({
    gameMsg: "shuffle_hand_extra",
    shuffle_hand_extra: {
      player: m.player,
      zone: m.identifier === 33 ? ygopro.CardZone.HAND : ygopro.CardZone.EXTRA,
      cards: m.cards,
    },
  }));
for (const Type of [wire.YGOProMsgTossCoin, wire.YGOProMsgTossDice])
  register(Type, (m) => ({
    gameMsg: "toss",
    toss: {
      player: m.player,
      toss_type:
        m.identifier === 130
          ? G.MsgToss.TossType.COIN
          : G.MsgToss.TossType.DICE,
      res: m.results,
    },
  }));
register(wire.YGOProMsgHandRes, (m) => ({
  gameMsg: "hand_res",
  hand_res: {
    result1: decodeHand(m.result & 3),
    result2: decodeHand((m.result >> 2) & 3),
  },
}));
register(wire.YGOProMsgReverseDeck, () => ({
  gameMsg: "shuffle_deck",
  shuffle_deck: { player: 0, deckOperation: { kind: "reverse" } },
}));
register(wire.YGOProMsgDeckTop, (m) => ({
  gameMsg: "shuffle_deck",
  shuffle_deck: {
    player: m.player,
    deckOperation: {
      kind: "top",
      offset: m.sequence,
      code: m.code & 0x7fffffff,
      faceup: (m.code & 0x80000000) !== 0,
    },
  },
}));
register(wire.YGOProMsgShuffleSetCard, (m) => ({
  gameMsg: "shuffle_set_card",
  shuffle_set_card: {
    zone: numberToCardZone(m.location) ?? ygopro.CardZone.DECK,
    from_locations: m.cards.map((card) => cardLocation(card.oldLocation)),
    overlay_locations: m.cards.map((card) => cardLocation(card.newLocation)),
  },
}));
for (const Type of [
  wire.YGOProMsgConfirmCards,
  wire.YGOProMsgConfirmDeckTop,
  wire.YGOProMsgConfirmExtraTop,
])
  register(Type, (m) => ({
    gameMsg: "confirm_cards",
    confirm_cards: {
      player: m.player,
      cards: m.cards.map(cardInfo),
      is_decktop: m.identifier === 30 ? true : undefined,
      extraTop: m.identifier === 42 || undefined,
      skipPanel: ("skipPanel" in m && !!m.skipPanel) || undefined,
    },
  }));
register(wire.YGOProMsgFieldDisabled, (m) => ({
  gameMsg: "field_disabled",
  field_disabled: {
    actions: [0, 1].flatMap((controller) => [
      ...Array.from({ length: 7 }, (_, sequence) => ({
        controller,
        zone: ygopro.CardZone.MZONE,
        sequence,
        disabled: !!(m.disabledField & (1 << (controller * 16 + sequence))),
      })),
      ...Array.from({ length: 8 }, (_, sequence) => ({
        controller,
        zone: ygopro.CardZone.SZONE,
        sequence,
        disabled: !!(m.disabledField & (1 << (controller * 16 + 8 + sequence))),
      })),
    ]),
  },
}));
for (const Type of [wire.YGOProMsgAnnounceRace, wire.YGOProMsgAnnounceAttrib])
  register(Type, (m) => {
    const race = m instanceof wire.YGOProMsgAnnounceRace;
    const available = race ? m.availableRaces : m.availableAttributes;
    return {
      gameMsg: "announce",
      announce: {
        player: m.player,
        min: m.count,
        announce_type: race
          ? G.MsgAnnounce.AnnounceType.RACE
          : G.MsgAnnounce.AnnounceType.Attribute,
        options: Array.from({ length: race ? 26 : 7 }, (_, code) => code)
          .filter((code) => available & (1 << code))
          .map((code) => ({ code, response: 1 << code })),
      },
    };
  });
register(wire.YGOProMsgAnnounceCard, (m) => ({
  gameMsg: "announce",
  announce: {
    min: 0,
    player: m.player,
    announce_type: G.MsgAnnounce.AnnounceType.Card,
    options: m.opcodes.map((code) => ({ code, response: code })),
  },
}));
register(wire.YGOProMsgAnnounceNumber, (m) => ({
  gameMsg: "announce",
  announce: {
    min: 0,
    player: m.player,
    announce_type: G.MsgAnnounce.AnnounceType.Number,
    options: m.numbers.map((code, response) => ({ code, response })),
  },
}));
function relation(
  kind: "equip" | "unequip" | "target" | "cancel-target",
  card: WireLocation,
  target?: WireLocation,
): G {
  const location = cardLocation(card);
  const action = new G.MsgUpdateData.Action({
    location,
    relationUpdate: { kind, target: target && cardLocation(target) },
  });
  return {
    gameMsg: "update_data",
    update_data: {
      player: location.controller,
      zone: location.zone,
      actions: [action],
    },
  };
}
register(wire.YGOProMsgEquip, (m) => relation("equip", m.equip, m.target));
register(wire.YGOProMsgUnequip, (m) => relation("unequip", m.card));
register(wire.YGOProMsgCardTarget, (m) => relation("target", m.card1, m.card2));
register(wire.YGOProMsgCancelTarget, (m) =>
  relation("cancel-target", m.card1, m.card2),
);
register(wire.YGOProMsgReloadField, (m) => ({
  gameMsg: "reload_field",
  reload_field: {
    duel_rule: m.duelRule,
    actions: m.players.map((player, index) => {
      const zones: G.MsgReloadField.ZoneAction[] = [];
      for (const [cards, zone] of [
        [player.mzone, ygopro.CardZone.MZONE],
        [player.szone, ygopro.CardZone.SZONE],
      ] as const)
        cards.forEach((card, sequence) => {
          if (card.occupied)
            zones.push({
              zone,
              sequence,
              position: numberToCardPosition(card.position ?? 0),
              overlay_count: card.xyzCount ?? 0,
            });
        });
      for (const [count, zone] of [
        [player.deckCount, ygopro.CardZone.DECK],
        [player.handCount, ygopro.CardZone.HAND],
        [player.graveCount, ygopro.CardZone.GRAVE],
        [player.removedCount, ygopro.CardZone.REMOVED],
        [player.extraCount, ygopro.CardZone.EXTRA],
      ] as const)
        for (let sequence = 0; sequence < count; sequence++)
          zones.push({
            overlay_count: 0,
            zone,
            sequence,
            position:
              zone === ygopro.CardZone.DECK ||
              (zone === ygopro.CardZone.EXTRA &&
                sequence < count - player.extraPCount)
                ? ygopro.CardPosition.FACEDOWN_ATTACK
                : ygopro.CardPosition.FACEUP_ATTACK,
          });
      return {
        chain_actions: m.chains
          .filter((ch) => ch.triggerController === index)
          .map((ch) => ({
            chain_code: ch.code,
            index: m.chains.indexOf(ch) + 1,
            location: chainCardLocation(ch),
            triggering_controller: ch.triggerController,
            triggering_location: ch.triggerLocation,
            triggering_sequence: ch.triggerSequence,
            effect_description: ch.desc,
          })),
        player: index,
        lp: player.lp,
        zone_actions: zones,
      };
    }),
  },
}));

/** 单条解码，未知消息不会中断同一网络帧的后续包。 */
export function decodeGame(data: Uint8Array): G {
  if (!data.length) throw new Error("对局消息为空");
  validateGameFrame(data);
  const id = data[0];
  if (
    id === 7 &&
    data.length >= 8 &&
    new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(
      4,
      true,
    ) !==
      data.length - 4
  )
    throw new Error("单卡查询长度无效");
  if (id === 235)
    return {
      gameMsg: "sibyl_name",
      sibyl_name: decodeReplayNames(data.subarray(1)),
    };
  if (id === 1) return { gameMsg: "retry" };
  if (id === 34) return { gameMsg: "refresh_deck", player: data[1] };
  if (id === 163 || id === 164)
    return {
      gameMsg: id === 163 ? "ai_name" : "show_hint",
      text: new TextDecoder().decode(data.subarray(3, -1)),
    };
  if (id === 80 || id === 81) {
    const locations = Array.from({ length: data[2] }, (_, i) =>
      cardLocation({
        controller: data[3 + 4 * i],
        location: data[4 + 4 * i],
        sequence: data[5 + 4 * i],
        position: data[6 + 4 * i],
      }),
    );
    return {
      gameMsg: id === 80 ? "card_selected" : "random_selected",
      player: data[1],
      locations,
    };
  }

  // 历史 MSG_START 没有 duelRule；补齐后仍由库解码。
  if (id === 4 && data.length === 18) {
    const normalized = new Uint8Array(19);
    normalized.set(data.subarray(0, 2));
    normalized.set(data.subarray(2), 3);
    data = normalized;
  }
  // 当前库按交错排列读取盖卡洗混，服务器先写完原位置，再写全部目标位置。
  if (id === 36) {
    const count = data[2];
    if (data.length !== 3 + count * 8) throw new Error("盖卡洗混消息长度无效");
    const normalized = Uint8Array.from(data);
    for (let index = 0; index < count; index++) {
      normalized.set(
        data.subarray(3 + index * 4, 7 + index * 4),
        3 + index * 8,
      );
      normalized.set(
        data.subarray(3 + (count + index) * 4, 7 + (count + index) * 4),
        7 + index * 8,
      );
    }
    data = normalized;
  }
  return (
    decoders.get(id)?.(data) ?? {
      gameMsg: "unimplemented",
      unimplemented: {
        command: id,
        ...(data.length > 1 ? { payload: data.subarray(1) } : {}),
      },
    }
  );
}
