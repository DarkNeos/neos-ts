import { proxy, ref, subscribe } from "valtio";
import {
  YGOProStocHsPlayerChange,
  YGOProStocHsPlayerEnter,
  YGOProStocTypeChange,
} from "ygopro-msg-encode";
import { writeYrp3dPackets } from "ygopro-yrp3d-encode";

import { roomSeatsBySide } from "@/api/ocgcore/duelSeats";
import { YgoProPacket } from "@/api/ocgcore/ocgAdapter/packet";
import {
  MSG_SIBYL_NAME,
  MSG_START,
  MSG_TAG_SWAP,
  MSG_WIN,
  STOC_GAME_MSG,
  STOC_HS_PLAYER_CHANGE,
  STOC_HS_PLAYER_ENTER,
  STOC_JOIN_GAME,
  STOC_REPLAY,
  STOC_TYPE_CHANGE,
} from "@/api/ocgcore/ocgAdapter/protoDecl";
import type { ReplayDeck } from "@/api/ocgcore/replayDecks";
import { encodeReplayNames } from "@/api/ocgcore/replayNames";
import { replayPresentation } from "@/infra/replayPresentation";
import { sleep } from "@/infra/sleep";

import { resetDuelDialogs } from "./duelDialogs";
import { DEFAULT_REPLAY_ADVANCE_MASK, ReplayPlayback } from "./replayPlayback";
import { type NeosStore } from "./shared";

export {
  DEFAULT_REPLAY_ADVANCE_MASK,
  ReplayAdvanceFlag,
} from "./replayPlayback";

// 对局中每一次状态改变的记录
interface ReplaySpot {
  packet: ReplayPacket; // 将会保存在回放文件中的数据
}

// 保存回放信息的数据包
interface ReplayPacket {
  func: number; // 内部 GAME_MSG 消息号或服务器录像记录号
  extraData: ArrayBuffer;
}

// 保存对局回放数据的`Store`
class ReplayStore implements NeosStore {
  private recordingFilename?: string;
  private recordingPlayers: (string | undefined)[] = [];
  private recordingSeat?: number;
  private recordingTag = false;
  private recordingTeams?: string[][];
  private recordingActive = [false, true];
  recordedCount = 0;
  private recordingGames: { start: number; hasReplay: boolean }[] = [];
  private lastResult = 0;
  get recordedGames() {
    return this.recordingGames.length;
  }
  get hasCurrentResult() {
    return this.lastResult > 0 && this.lastResult === this.recordedGames;
  }
  get serverReplays() {
    return this.recordingGames.filter((game) => game.hasReplay).length;
  }
  private completeThrough(count: number) {
    return (
      this.recordingGames.length >= count &&
      this.recordingGames.slice(0, count).every((game) => game.hasReplay)
    );
  }
  lastReplay: { buffers: ArrayBuffer[]; filename: string } | null = null;
  /** 保留当前录像的快照，离开对局清空记录后仍可下载最后一份。 */
  archive(throughGame = this.recordedGames) {
    if (!this.isReplay && this.inner.length) {
      this.recordingFilename ??= `${new Date()
        .toISOString()
        .replace(/[:.]/g, "-")}.neos.yrp3d`;
      this.lastReplay = ref({
        buffers: this.encode(throughGame),
        filename: this.recordingFilename,
      });
    }
  }

  download(throughGame = this.recordedGames) {
    this.archive(throughGame);
    if (!this.lastReplay) return;
    const url = URL.createObjectURL(
      new Blob(this.lastReplay.buffers, { type: "application/octet-stream" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = this.lastReplay.filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** 等待已录制各局的服务器录像，其中包含本地动作记录没有的完整卡组信息。 */
  async waitForServerReplay() {
    if (this.completeThrough(this.recordedGames)) return true;
    // 固定本次等待的局数；记录被重置时及时结束，避免继续等待旧对局。
    const games = this.recordedGames;
    return new Promise<boolean>((resolve) => {
      const finish = (complete: boolean) => {
        clearTimeout(timer);
        unsubscribe();
        resolve(complete);
      };
      const unsubscribe = subscribe(replayStore, () => {
        if (this.completeThrough(games)) finish(true);
        else if (this.recordedGames < games) finish(false);
      });
      // 预留浏览器响应保存点击并发起下载的时间。
      const timer = setTimeout(() => finish(false), 4000);
    });
  }

  isReplay: boolean = false; // 是否进入了回放模式
  playbackReady = false;
  paused: boolean = false;
  waiting: boolean = false;
  currentIndex: number = -1;
  inner: ReplaySpot[] = ref([]);
  total = 0;
  seeking = false;
  rebuilding = false;
  renderPending = false;
  ended = false;
  speed = 1;
  swapped = false;
  revision = 0;
  keyframes: number[] = ref([]);
  turns: number[] = ref([]);
  decks: ReplayDeck[] = [];
  deckError = "";
  game = 0;

  setTimeline(messages: (string | undefined)[]) {
    replayPlayback.setTimeline(messages);
  }

  setSpeed(speed: number) {
    replayPlayback.setSpeed(speed);
  }

  seek(index: number) {
    return replayPlayback.seek(index);
  }

  previous() {
    return replayPlayback.previous();
  }

  restart() {
    return replayPlayback.restart();
  }

  nextTurn() {
    return replayPlayback.nextTurn();
  }

  swapView() {
    return replayPlayback.swapView();
  }

  finishRender(revision: number) {
    replayPlayback.finishRender(revision);
  }

  cancelPlayback() {
    replayPlayback.cancel();
  }

  beginReplay() {
    this.playbackReady = false;
    replayPlayback.begin();
    this.game = 0;
  }

  /** 在网络接收时保存原始消息，记录不受动画、选卡等待或结算弹窗影响。 */
  record(ygoPacket: YgoProPacket) {
    // 房间消息和开局可能在同一批到达，不能依赖尚未处理完的界面状态。
    if (ygoPacket.proto === STOC_JOIN_GAME) {
      this.recordingTag = ygoPacket.exData[5] === 2;
      return;
    }
    if (ygoPacket.proto === STOC_HS_PLAYER_ENTER) {
      const { pos, name } = new YGOProStocHsPlayerEnter().fromPayload(
        ygoPacket.exData,
      );
      if (pos < 6) this.recordingPlayers[pos] = name;
      return;
    }
    if (ygoPacket.proto === STOC_TYPE_CHANGE) {
      this.recordingSeat = new YGOProStocTypeChange().fromPayload(
        ygoPacket.exData,
      ).playerPosition;
      return;
    }
    if (ygoPacket.proto === STOC_HS_PLAYER_CHANGE) {
      const { status } = new YGOProStocHsPlayerChange().fromPayload(
        ygoPacket.exData,
      );
      const from = status >> 4;
      const to = status & 15;
      if (from < 6 && to < 6) {
        const name = this.recordingPlayers[from];
        this.recordingPlayers[from] = undefined;
        this.recordingPlayers[to] = name;
        if (this.recordingSeat === from) this.recordingSeat = to;
      } else if (to === 8 || to === 11) {
        this.recordingPlayers[from] = undefined;
      }
      return;
    }
    if (![STOC_GAME_MSG, STOC_REPLAY].includes(ygoPacket.proto)) return;
    const packet = ygoPacket2replayPacket(ygoPacket);
    this.recordedCount += 1;
    if (ygoPacket.proto === STOC_REPLAY) {
      // 服务器录像没有局号，按最近一次结算归属。某局可能没有录像，
      // 不能用已收到的录像数量推断局次。
      const game = this.lastResult || this.recordedGames;
      if (game) this.recordingGames[game - 1].hasReplay = true;
      const next = this.recordingGames[game];
      if (next) {
        // YRP3D 以 START 分局，迟到的卡组也必须写在下一局开头之前。
        this.inner.splice(next.start, 0, { packet });
        for (const later of this.recordingGames.slice(game)) later.start++;
      } else this.inner.push({ packet });
      return;
    }
    if (packet.func === MSG_START)
      this.recordingGames.push({ start: this.inner.length, hasReplay: false });
    if (packet.func === MSG_WIN) this.lastResult = this.recordedGames;
    this.inner.push({ packet });
    if (packet.func === MSG_START) this.recordPlayerNames(ygoPacket.exData[1]);
    else if (packet.func === MSG_TAG_SWAP && this.recordingTag) {
      const side = ygoPacket.exData[1];
      if (side === 0 || side === 1) {
        this.recordingActive[side] = !this.recordingActive[side];
        this.appendPlayerNames();
      }
    }
  }

  private recordPlayerNames(playerType: number) {
    // 名称记录按先后攻排列；观战开局的低位表示首个席位的先后攻。
    this.recordingTeams = undefined;
    this.recordingActive = [false, true];
    const seat = playerType & 0xf0 ? 0 : this.recordingSeat;
    const size = this.recordingTag ? 2 : 1;
    if (seat === undefined || seat >= 2 * size) return;
    const teams = roomSeatsBySide(seat, playerType & 1, size).map((seats) =>
      seats.map((index) => this.recordingPlayers[index] ?? ""),
    );
    if (!teams[0][0] || !teams[1][0]) return;
    this.recordingTeams = teams;
    this.appendPlayerNames();
  }

  restoreTagPartners(partners: [boolean, boolean]) {
    if (
      !this.recordingTag ||
      partners.every((seat, i) => seat === this.recordingActive[i])
    )
      return;
    this.recordingActive = [...partners];
    this.appendPlayerNames();
  }

  private appendPlayerNames() {
    if (!this.recordingTeams) return;
    const payload = encodeReplayNames(
      this.recordingTeams,
      this.recordingActive,
    );
    this.inner.push({
      packet: { func: MSG_SIBYL_NAME, extraData: payload.buffer },
    });
  }

  pause() {
    replayPlayback.pause();
  }

  resume() {
    replayPlayback.resume();
  }

  advance(advanceMask = DEFAULT_REPLAY_ADVANCE_MASK) {
    replayPlayback.advance(advanceMask);
  }

  advanceToNextKey() {
    replayPlayback.advance();
  }

  advanceTo(advanceMask: number) {
    replayPlayback.advance(advanceMask);
  }

  encode(throughGame = this.recordedGames): ArrayBuffer[] {
    const next = this.recordingGames[throughGame];
    const records = next ? this.inner.slice(0, next.start) : this.inner;
    return [
      writeYrp3dPackets(
        records.map(({ packet }) => ({
          type: packet.func,
          payload: new Uint8Array(packet.extraData),
        })),
      ).slice().buffer as ArrayBuffer,
    ];
  }
  reset() {
    this.archive();
    this.recordedCount = 0;
    this.recordingGames = [];
    this.lastResult = 0;
    this.decks = [];
    this.deckError = "";
    this.cancelPlayback();
    this.total = 0;
    this.ended = false;
    this.swapped = false;
    this.recordingFilename = undefined;
    this.recordingPlayers = [];
    this.recordingSeat = undefined;
    this.recordingTag = false;
    this.recordingTeams = undefined;
    this.inner.splice(0);
    this.isReplay = false;
    this.playbackReady = false;
    this.paused = false;
    this.waiting = false;
    this.currentIndex = -1;
  }
}

// 231 是文件格式中的服务器录像记录号；GAME_MSG 则保存内部消息号与后续数据。
const ygoPacket2replayPacket = (ygoPacket: YgoProPacket): ReplayPacket => ({
  func: ygoPacket.proto === STOC_REPLAY ? 231 : ygoPacket.exData[0],
  // 拷贝有效范围，兼容 Buffer 子视图，避免记录整个底层缓冲区。
  extraData: new Uint8Array(
    ygoPacket.proto === STOC_REPLAY
      ? ygoPacket.exData
      : ygoPacket.exData.subarray(1),
  ).buffer,
});

export const replayStore = proxy(new ReplayStore());
// 必须写入实际的 proxy，才能让定位进度和渲染等待通知界面。
export const replayPlayback = new ReplayPlayback(
  replayStore,
  replayPresentation,
  async (duration) => {
    await sleep(duration);
  },
  resetDuelDialogs,
);
