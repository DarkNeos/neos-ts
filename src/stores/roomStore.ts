// 等待房间页面的状态管理
import { proxy } from "valtio";

import { ygopro } from "@/api";
import { roomSeatsBySide } from "@/api/ocgcore/duelSeats";
import StocHsPlayerChange = ygopro.StocHsPlayerChange;
import SelfType = ygopro.StocTypeChange.SelfType;
import HandType = ygopro.HandType;
import { type NeosStore } from "./shared";

export interface Player {
  name: string; // 玩家的昵称
  state: StocHsPlayerChange.State; // 玩家当前状态
  moraResult?: HandType; // 玩家的猜拳结果
  isMe?: boolean;
  deckInfo?: DeckInfo;
  uploadedDeckKey?: string;
  deckChecks?: {
    uploads: number;
    attempts: number;
    replies: number;
    oldUploads: number;
    oldAttempts: number;
    implicit: boolean;
  };
  unassignedDeckError?: string;
  deckError?: string;
}

// An edit or switch permanently excludes earlier submissions, even on A → B → A.
export function invalidateDeckChecks(player: Player) {
  const checks = player.deckChecks;
  if (checks) {
    checks.oldUploads = checks.uploads;
    checks.oldAttempts = checks.attempts;
  }
  player.deckError = undefined;
  player.unassignedDeckError = undefined;
}

export function recordDeckUpload(
  player: Player,
  key: string,
  preparing: boolean,
  implicit: boolean,
) {
  if (player.uploadedDeckKey !== key) invalidateDeckChecks(player);
  player.uploadedDeckKey = key;
  player.deckChecks ??= {
    uploads: 0,
    attempts: 0,
    replies: 0,
    oldUploads: 0,
    oldAttempts: 0,
    implicit,
  };
  player.deckChecks.uploads++;
  if (preparing) player.deckChecks.attempts++;
}

// Each check ends with READY or DECKERROR. NO_READY can precede the reason.
// JOIN_GAME does not advertise whether UPDATE_DECK alone causes a check.
// Count both possible reply streams until an extra reply proves it does.
export function settleDeckCheck(player: Player, rejection?: string) {
  const checks = player.deckChecks;
  if (!checks || checks.replies >= checks.uploads) {
    if (rejection === undefined) {
      player.deckError = undefined;
      player.unassignedDeckError = undefined;
    }
    return false;
  }
  const reply = ++checks.replies;
  if (reply > checks.attempts) checks.implicit = true;
  if (reply <= checks.oldAttempts) return true;
  player.unassignedDeckError = undefined;
  if (reply <= checks.oldUploads) {
    if (!checks.implicit) player.unassignedDeckError = rejection;
    return true;
  }
  player.deckError = rejection;
  return true;
}

// 卡组的数量信息，在猜拳阶段由后端传入
interface DeckInfo {
  mainSize: number;
  extraSize: number;
  sideSize: number;
}

// 房间内当前的阶段
export enum RoomStage {
  WAITING = 0, // 正在准备
  MORA = 1, // 进入猜拳阶段，但还未选择猜拳
  HAND_SELECTING = 2, // 正在选择猜拳
  HAND_SELECTED = 3, // 选择完猜拳，等待后端返回结果
  TP_SELECTING = 4, // 正在选边
  TP_SELECTED = 5, // 选边完成，等待后端返回结果
  DUEL_START = 6, // 决斗开始
}

export class RoomStore implements NeosStore {
  rules?: ygopro.StocJoinGame;
  lflist: number | null = null;
  timeLimit: number | null = null; // null 表示尚未收到房间时限，0 表示不限时
  mode: number | null = null; // 服务器确认的模式：单局、比赛或组队
  joined: boolean = false; // 是否已经加入房间
  isSinglePlayer: boolean = false; // 从单人模式入口建立的 AI 对局
  deferDeckUpload = false;
  // Repeated server prompts can have the same stage and options.
  choiceGeneration = 0;
  enteredWithoutCode = false;
  allowsRoomAI = false;
  allowSpectatorSwitch = true;
  localPlayerName = ""; // Nickname sent in PLAYER_INFO for this connection.
  players: (Player | undefined)[] = Array.from({ length: 4 }).map(
    (_) => undefined,
  ); // 进入房间的玩家列表
  observerCount: number = 0; // 观战者数量
  isHost: boolean = false; // 当前玩家是否是房主
  selfType: SelfType = 0; // 当前玩家的类型
  stage: RoomStage = RoomStage.WAITING;
  errorMsg?: string = undefined; // 错误信息

  // Synchronous subscribers must never see a new id on the previous action.
  requestChoice(stage: RoomStage.HAND_SELECTING | RoomStage.TP_SELECTING) {
    if (this.stage === stage) this.choiceGeneration++;
    else this.stage = stage;
  }

  get canAddAI() {
    if (
      !this.allowsRoomAI ||
      !this.joined ||
      !this.isHost ||
      this.stage !== RoomStage.WAITING ||
      this.mode === null
    )
      return false;
    const capacity =
      this.mode === 2 ? 4 : this.mode === 0 || this.mode === 1 ? 2 : 0;
    return this.players.filter(Boolean).length < capacity;
  }

  get localSeat(): number | undefined {
    return this.selfType >= SelfType.PLAYER1 &&
      this.selfType <= SelfType.PLAYER6
      ? this.selfType - 1
      : undefined;
  }

  /** 自动操作仅适用于已确认入房、且本地身份唯一的单局玩家。 */
  get confirmedSingleSeat() {
    const seat = this.localSeat;
    if (
      this.joined &&
      this.mode === 0 &&
      (seat === 0 || seat === 1) &&
      this.players[seat]?.isMe &&
      this.players.filter((player) => player?.isMe).length === 1
    )
      return seat;
    return undefined;
  }

  // Active room seats indexed by engine side. Only live tag duels set this pair.
  tagSeats?: [number, number] = undefined;

  get localTeam() {
    return (this.localSeat ?? 0) >> 1;
  }

  startTagDuel(
    localSide: number,
    partners: [boolean, boolean] = [false, true],
  ) {
    const [first, second] = roomSeatsBySide(this.localSeat ?? 0, localSide, 2);
    this.tagSeats = [first[Number(partners[0])], second[Number(partners[1])]];
  }

  swapTagPlayer(side: number) {
    if (this.tagSeats && (side === 0 || side === 1)) this.tagSeats[side] ^= 1;
  }

  getTagChatPlayer(wireSeat: number) {
    if (!this.tagSeats || wireSeat < 0 || wireSeat > 3) return;
    const team = this.tagSeats[wireSeat >> 1] >> 1;
    return this.players[team * 2 + (wireSeat % 2)];
  }

  getTagPlayer(team: number) {
    const seat = this.tagSeats?.find((index) => index >> 1 === team);
    return this.players[seat ?? team * 2];
  }

  getMePlayer() {
    if (this.mode === 2) return this.getTagPlayer(this.localTeam);
    // 观战者不占玩家席位，下方显示第一个席位，上方显示第二个席位。
    if (this.selfType === SelfType.OBSERVER) return this.players[0];
    return this.players.find((player) => player?.isMe);
  }
  getOpPlayer() {
    if (this.mode === 2) return this.getTagPlayer(1 - this.localTeam);
    if (this.selfType === SelfType.OBSERVER) return this.players[1];
    return this.players.find((player) => player !== undefined && !player.isMe);
  }

  reset(): void {
    this.rules = undefined;
    this.lflist = null;
    this.timeLimit = null;
    this.mode = null;
    this.tagSeats = undefined;
    this.joined = false;
    this.isSinglePlayer = false;
    this.players = [];
    this.localPlayerName = "";
    this.deferDeckUpload = false;
    this.choiceGeneration = 0;
    this.enteredWithoutCode = false;
    this.allowsRoomAI = false;
    this.allowSpectatorSwitch = true;
    this.observerCount = 0;
    this.isHost = false;
    this.selfType = SelfType.UNKNOWN;
    this.stage = RoomStage.WAITING;
    this.errorMsg = undefined;
  }
}

export const roomStore = proxy<RoomStore>(new RoomStore());
