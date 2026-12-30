/* eslint valtio/avoid-this-in-proxy: 0 */
import { proxy, ref } from "valtio";

import { ygopro } from "@/api";

import { ActiveActionProcess } from "../activeActionProcess";
import { BattlePresentation } from "../battlePresentation";
import type { CardType } from "../cardStore";
import { registerDuelDialogReset, runDuelCleanup } from "../duelDialogs";
import { type NeosStore } from "../shared";
import { remainingTime } from "./clock";
import { ChainSetting, InitInfo, MatState } from "./types";

/**
 * 根据自己的先后手判断是否是自己
 * 原本名字叫judgeSelf
 */
export const isMe = (
  controller: number,
  view: Pick<MatStore, "selfType" | "observerSide"> = matStore,
): boolean => {
  switch (view.selfType) {
    case 1:
      // 自己是先攻
      return controller === 0;
    case 2:
      // 自己是后攻
      return controller === 1;
    default:
      // 自己是观战者
      return controller % 2 === view.observerSide;
  }
};

const defaultInitInfo = {
  masterRule: "UNKNOWN",
  name: "?",
  life: -1, // 特地设置一个不可能的值
  deckSize: 0,
  extraSize: 0,
};

function createInitialState(owner: () => MatStore) {
  const getWhom = (controller: number) =>
    isMe(controller, owner()) ? "me" : "op";
  const initInfo: MatState["initInfo"] = proxy({
    me: { ...defaultInitInfo },
    op: { ...defaultInitInfo },
    of: (controller: number) => initInfo[getWhom(controller)],
    set: (controller: number, obj: Partial<InitInfo>) => {
      initInfo[getWhom(controller)] = {
        ...initInfo[getWhom(controller)],
        ...obj,
      };
    },
  });

  const initialState: Omit<MatState, "reset" | "clearPhaseCommands"> = {
    chains: [],
    attackMessage: null,
    attackDeclaration: null,
    chainCards: [],
    playerHints: {},
    timeLimits: {
      activePlayer: null,
      receivedAt: 0,
      limit: 0,
      // 时间限制
      me: -1,
      op: -1,
      of: (controller: number) => owner().timeLimits[getWhom(controller)],
      set: (controller: number, time: number) => {
        owner().stopClock();
        owner().timeLimits[getWhom(controller)] = Math.max(0, time);
        owner().timeLimits.limit = Math.max(owner().timeLimits.limit, time);
        owner().timeLimits.activePlayer = controller;
        owner().timeLimits.receivedAt = Date.now();
      },
    },
    stopClock: () => {
      const clock = owner().timeLimits;
      if (clock.activePlayer === null) return;
      const who = getWhom(clock.activePlayer);
      clock[who] = remainingTime(clock[who], clock.receivedAt, Date.now());
      clock.activePlayer = null;
    },
    initInfo,
    selfType: ygopro.StocTypeChange.SelfType.UNKNOWN,
    waitingForPlayer: false,
    hint: { code: -1 },
    currentPlayer: -1,
    phase: {
      currentPhase: ygopro.StocGameMessage.MsgNewPhase.PhaseType.UNKNOWN,
      command: null,
      enableBp: false, // 允许进入战斗阶段
      enableM2: false, // 允许进入M2阶段
      enableEp: false, // 允许回合结束
    },
    unimplemented: 0,
    handResults: {
      me: 0,
      op: 0,
      of: (controller: number) => owner().handResults[getWhom(controller)],
      set(controller, result) {
        owner().handResults[getWhom(controller)] = result;
      },
    },
    tossResult: undefined,
    chainSetting: ChainSetting.CHAIN_SMART,
    deckReserved: false,
    duelEnd: false,
    // methods
    isMe: (player) => isMe(player, owner()),
    turnCount: 0,
    error: "",
  };

  return initialState;
}

export class MatStore implements MatState, NeosStore {
  readonly activeActions = ref(new ActiveActionProcess<CardType>());
  readonly battlePresentation = ref(new BattlePresentation());
  attackMessage: MatState["attackMessage"] = null;
  attackDeclaration: MatState["attackDeclaration"] = null;
  private readonly initial = ref(createInitialState(() => proxy(this)));
  stopClock = this.initial.stopClock;
  chains = this.initial.chains;
  chainCards: MatState["chainCards"] = [];
  playerHints: MatState["playerHints"] = {};
  chainSetting = this.initial.chainSetting;
  deckReserved = this.initial.deckReserved;
  timeLimits = this.initial.timeLimits;
  initInfo = this.initial.initInfo;
  observerSide = 0;
  selfType = this.initial.selfType;
  waitingForPlayer = this.initial.waitingForPlayer;
  hint = this.initial.hint;
  currentPlayer = this.initial.currentPlayer;
  phase = this.initial.phase;
  unimplemented = this.initial.unimplemented;
  handResults = this.initial.handResults;
  tossResult = this.initial.tossResult;
  duelEnd = this.initial.duelEnd;
  turnCount = this.initial.turnCount;
  error = this.initial.error;

  // methods
  isMe = this.initial.isMe;
  clearAttack(): void {
    this.attackMessage = null;
    this.clearAttackPresentation();
  }
  clearAttackPresentation(): void {
    this.attackDeclaration = null;
    this.battlePresentation.cancel();
  }
  /** 洗牌或身份隐藏后解除卡片绑定，保留连锁列表中的公开发动记录。 */
  clearChainBindings(uuids: readonly string[]): void {
    const hidden = new Set(uuids);
    for (const entry of this.chainCards) {
      if (entry.cardUuid && hidden.has(entry.cardUuid))
        entry.cardUuid = undefined;
      entry.targets = entry.targets?.filter((uuid) => !hidden.has(uuid));
    }
  }
  clearPhaseCommands(): void {
    this.activeActions.reset();
    this.phase.command = null;
    this.phase.enableBp = false;
    this.phase.enableM2 = false;
    this.phase.enableEp = false;
  }
  reset(): void {
    this.clearAttack();
    this.activeActions.reset();
    this.chains = [];
    this.chainCards = [];
    this.playerHints = {};
    this.deckReserved = false;
    this.timeLimits.me = -1;
    this.timeLimits.op = -1;
    this.timeLimits.activePlayer = null;
    this.timeLimits.receivedAt = 0;
    this.timeLimits.limit = 0;
    this.initInfo.me = { ...defaultInitInfo };
    this.initInfo.op = { ...defaultInitInfo };
    this.observerSide = 0;
    this.selfType = ygopro.StocTypeChange.SelfType.UNKNOWN;
    this.waitingForPlayer = false;
    this.hint = { code: -1 };
    this.currentPlayer = -1;
    this.phase = {
      currentPhase: ygopro.StocGameMessage.MsgNewPhase.PhaseType.UNKNOWN,
      command: null,
      enableBp: false, // 允许进入战斗阶段
      enableM2: false, // 允许进入M2阶段
      enableEp: false, // 允许回合结束
    };
    this.unimplemented = 0;
    this.handResults.me = 0;
    this.handResults.op = 0;
    this.tossResult = undefined;
    this.duelEnd = false;
    this.turnCount = 0;
    this.error = this.initial.error;
  }
}

/**
 * 💡 决斗盘状态仓库，本文件核心，
 * 具体介绍可以点进`MatState`去看
 */
export const matStore = proxy<MatStore>(new MatStore());
registerDuelDialogReset(() => matStore.clearAttack(), "presentation");
registerDuelDialogReset(() => {
  if (!runDuelCleanup(() => matStore.clearPhaseCommands()))
    runDuelCleanup(() => matStore.activeActions.reset());

  matStore.chainCards = [];
  matStore.playerHints = {};
  matStore.waitingForPlayer = false;
  matStore.hint.zones = [];
});

// @ts-ignore 挂到全局，便于调试
window.matStore = matStore;
