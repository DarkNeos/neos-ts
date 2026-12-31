import { subscribe } from "valtio";

import { getUserU16Secret } from "@/api/mycard/u16Secret";
import { STOC_DUEL_END } from "@/api/ocgcore/ocgAdapter/protoDecl";
import type { ReplayPlaybackInput } from "@/api/ocgcore/replay";
import { getUIContainer, initUIContainer } from "@/container/compat";
import type { SessionSource } from "@/container/sessionSource";
import { WebSocketStream } from "@/infra";
import { isStandalone } from "@/infra/browser";
import { beginLive, bindLive, failLive, leaveLive } from "@/infra/diagnostics";
import { fetchMenu } from "@/middleware/roomAI";
import {
  initReplaySocket,
  initSocket,
  type LiveDuel,
} from "@/middleware/socket";
import { DuelResume } from "@/service/duelResume";
import { pollSocketLooper } from "@/service/executor";
import { isCustomAIRoom } from "@/service/room/aiMenu";
import {
  type PreviousRoom,
  RematchHandshake,
  waitingTitle,
} from "@/service/room/rematch";
import {
  accountStore,
  matStore,
  placeStore,
  replayStore,
  resetUniverse,
  RoomStage,
  roomStore,
  type TrainingSession,
  trainingStore,
} from "@/stores";
import { connectionStore } from "@/stores/connectionStore";
import { resetDuelDialogs } from "@/stores/duelDialogs";
import { duelRouteState } from "@/ui/Duel/route";
import i18next from "@/ui/I18N/resources";

import { initializeApp } from "../Layout/utils";

// 退出或新建连接时递增；资源加载和旧连接回调只能更新所属的当前会话。
let attempt = 0;
let activeConnection: WebSocketStream | undefined;

type Rematch =
  | { kind: "listed" | "named" }
  | { kind: "private"; accountId: number; encode: (secret: number) => string };

interface LiveSession extends LiveDuel {
  rematch?: Rematch;
  customOnConnected?: (conn: WebSocketStream) => void;
  readonly source: Exclude<SessionSource, "replay">;
  ip: string;
  player: string;
  passWd: string;
}

let live: LiveSession | undefined;
let resumeTimer: ReturnType<typeof setTimeout> | undefined;

let returning: { room: RoomResult; controller: AbortController } | undefined;

export function cancelRoomReturn(room: RoomResult) {
  if (returning?.room === room) disconnectSession();
}

export function disconnectSession() {
  returning?.controller.abort();
  returning = undefined;
  connectionStore.returningToRoom = false;
  closeConnection();
}

function closeConnection() {
  clearTimeout(resumeTimer);
  live = undefined;
  leaveLive();
  attempt += 1;
  replayStore.archive();
  activeConnection?.close();
  activeConnection = undefined;
  // 离开或重连时一并清除训练错误和自动准备标记。
  trainingStore.reset();
  resetDuelDialogs();
  matStore.stopClock();
  connectionStore.set("idle");
}

function canResume(session: LiveSession) {
  return (
    session.source !== "harness-host" &&
    session.game === "playing" &&
    !!session.deck &&
    roomStore.mode !== null &&
    location.pathname === "/duel" &&
    roomStore.stage === RoomStage.DUEL_START &&
    roomStore.localSeat !== undefined &&
    !roomStore.isSinglePlayer &&
    !trainingStore.session &&
    !matStore.duelEnd &&
    !replayStore.isReplay
  );
}

export function backgroundSession() {
  if (!live || connectionStore.phase !== "connected" || !canResume(live))
    return;
  if (!isStandalone()) return;
  live.background = true;
  live.returnedAt = undefined;
}

export function checkSessionConnection() {
  connectionStore.offline = !navigator.onLine;
  if (live?.background && !document.hidden && navigator.onLine) {
    live.background = false;
    live.returnedAt = Date.now();
  }
  if (activeConnection?.isClosed() && connectionStore.phase === "connected") {
    transportFailure("closed", i18next.t("Match:RejoinDuel"));
  }
  if (connectionStore.recovery === "automatic") resumeDuel();
}

function transportFailure(
  state: "closed" | "error",
  message?: string,
  kind?: "ws_timeout" | "dispatch_error",
) {
  clearTimeout(resumeTimer);
  // Receipt runs ahead of animation and the result modal. Keep draining the
  // stream, including on an error followed by close or a focus check.
  if (!kind && connectionStore.phase === "ended") return;
  // A send or a focus check may have detected this close before onclose.
  if (!kind && connectionStore.recovery) return;
  if (
    !kind &&
    live?.terminalPacket &&
    !trainingStore.error &&
    ["connected", "resuming"].includes(connectionStore.phase)
  ) {
    replayStore.archive();
    matStore.stopClock();
    connectionStore.set("ended");
    return;
  }
  const resuming = connectionStore.phase === "resuming";
  let recovery: typeof connectionStore.recovery;
  if (
    !kind &&
    live &&
    connectionStore.phase === "connected" &&
    canResume(live)
  ) {
    // WebKit can deliver the error just after visibilitychange or before focus.
    recovery =
      live.background ||
      (live.returnedAt !== undefined && Date.now() - live.returnedAt < 15_000)
        ? "automatic"
        : "manual";
  }
  failLive(kind ?? (state === "closed" ? "ws_closed" : "ws_error"));
  replayStore.archive();
  if (state !== "closed" || resuming || recovery === "automatic")
    activeConnection?.close();
  resetDuelDialogs(true);
  matStore.stopClock();
  connectionStore.set(
    state === "closed" && !trainingStore.error ? "disconnected" : "error",
    trainingStore.error ||
      (resuming ? i18next.t("Match:ResumeFailed") : message),
    recovery,
  );
  if (recovery === "automatic") resumeDuel();
}

function consume(conn: WebSocketStream, token: number, source: SessionSource) {
  const replay = source === "replay";
  if (!replay) bindLive(conn);
  activeConnection = conn;
  initUIContainer(conn, source);
  void pollSocketLooper(getUIContainer()).catch((error) => {
    if (token !== attempt) return;
    clearTimeout(resumeTimer);
    if (!replay) failLive("dispatch_error");
    conn.close();
    replayStore.archive();
    resetDuelDialogs(true);
    matStore.stopClock();
    connectionStore.set(
      "error",
      error instanceof Error
        ? error.message
        : i18next.t("Errors:ProcessingDuel"),
    );
  });
}

export function resumeDuel() {
  const session = live;
  if (
    !connectionStore.recovery ||
    !session ||
    session.background ||
    document.hidden ||
    !navigator.onLine ||
    !canResume(session) ||
    roomStore.mode === null
  )
    return;
  const players = Array.from(
    { length: roomStore.mode === 2 ? 4 : 2 },
    (_, i) => roomStore.players[i]?.name ?? "",
  );
  const deck = session.deck;
  if (!deck || players.some((name) => !name)) {
    connectionStore.set("error", i18next.t("Match:ResumeFailed"));
    return;
  }

  session.returnedAt = undefined;
  const token = ++attempt;
  activeConnection?.close();
  placeStore.clearAllInteractivity();
  placeStore.startPlaceSelection(1);
  beginLive();
  connectionStore.set("resuming");
  connectionStore.offline = false;
  const failed = i18next.t("Match:ResumeFailed");
  try {
    const resume = new DuelResume(
      {
        mode: roomStore.mode,
        selfType: roomStore.selfType,
        players,
        perspective: matStore.selfType,
      },
      () => conn.ws.send(deck),
      failed,
    );
    const conn = initSocket({
      ip: session.ip,
      player: session.player,
      passWd: session.passWd,
      duel: session,
      resume,
      onState: (state, message, kind) => {
        if (token !== attempt || state === "open") return;
        transportFailure(state, message, kind);
      },
      onRestored: () => {
        if (token !== attempt || connectionStore.phase !== "resuming") return;
        clearTimeout(resumeTimer);
        const partners = resume.tagPartners;
        if (partners)
          roomStore.startTagDuel(matStore.isMe(0) ? 0 : 1, partners);
        connectionStore.set("connected");
      },
    });
    consume(conn, token, session.source);
    connectionStore.generation++;
    resumeTimer = setTimeout(() => {
      if (token === attempt) transportFailure("error", failed, "ws_timeout");
    }, 20_000);
  } catch {
    transportFailure("error", failed);
  }
}

// WebSocket 建立仅表示传输可用，还需等入房回包和训练规则校验通过。
function waitForRoom(conn: WebSocketStream, token: number): Promise<void> {
  return new Promise((resolve, reject) => {
    let finished = false;
    const finish = (error?: string) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      stopRoom();
      stopConnection();
      error ? reject(new Error(error)) : resolve();
    };
    const inspect = () => {
      if (token !== attempt)
        return finish(i18next.t("Errors:CancelConnection"));
      if (roomStore.errorMsg) return finish(roomStore.errorMsg);
      if (["error", "disconnected", "idle"].includes(connectionStore.phase)) {
        return finish(
          connectionStore.message || i18next.t("Match:ConnectionClosed"),
        );
      }
      if (roomStore.joined) finish();
    };
    const stopRoom = subscribe(roomStore, inspect, true);
    const stopConnection = subscribe(connectionStore, inspect, true);
    const timer = setTimeout(() => {
      if (token === attempt) failLive("ws_timeout");
      conn.close();
      finish(i18next.t("Errors:JoinTimeout"));
    }, 20_000);
    inspect();
  });
}

function waitForReplayStart(
  conn: WebSocketStream,
  token: number,
): Promise<void> {
  return new Promise((resolve, reject) => {
    let finished = false;
    const finish = (error?: string) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      stopReplay();
      stopConnection();
      error ? reject(new Error(error)) : resolve();
    };
    const inspect = () => {
      if (token !== attempt) return finish(i18next.t("Errors:CancelReplay"));
      if (connectionStore.phase === "error")
        return finish(
          connectionStore.message || i18next.t("Errors:StartReplay"),
        );
      if (replayStore.playbackReady) finish();
    };
    const stopReplay = subscribe(replayStore, inspect, true);
    const stopConnection = subscribe(connectionStore, inspect, true);
    const timer = setTimeout(() => {
      conn.close();
      finish(i18next.t("Errors:MissingStart"));
    }, 20_000);
    inspect();
  });
}

/** 建立独立会话并等待服务端确认入房；false 表示该次连接已被取消。 */
export const connectSrvpro = async (
  params: {
    ip: string;
    player: string;
    passWd: string;
    spectate?: boolean;
    rematch?: Rematch;
    handshake?: RematchHandshake;
    onPacket?: Parameters<typeof initSocket>[0]["onPacket"];
    customOnConnected?: (conn: WebSocketStream) => void;
    singlePlayer?: boolean;
    deferDeckUpload?: boolean;
    allowRoomAI?: boolean;
    allowSpectatorSwitch?: boolean;
    training?: TrainingSession;
    signal?: AbortSignal;
  } & (
    | { source: "replay"; replayData: ReplayPlaybackInput }
    | { source: LiveSession["source"] }
  ),
): Promise<boolean> => {
  const { source } = params;
  const replay = source === "replay";
  if (params.signal?.aborted) return false;
  if (params.handshake) closeConnection();
  else disconnectSession();
  // Leaving a room cancels navigation, but the previous field request can
  // still be pending or failed. Never open a new live or replay stream into it.
  if (duelRouteState.notice) throw new Error(i18next.t(duelRouteState.notice));
  // 必须先结束旧会话再保存训练快照，避免旧连接的清理覆盖新状态。
  if (params.training) {
    resetUniverse();
    trainingStore.start(params.training);
  }
  if (!replay) beginLive();
  const token = attempt;
  const abort = () => {
    if (token === attempt) disconnectSession();
  };
  params.signal?.addEventListener("abort", abort, { once: true });
  roomStore.reset();
  roomStore.localPlayerName = params.player;
  roomStore.enteredWithoutCode = !replay && !params.passWd;
  roomStore.isSinglePlayer = params.singlePlayer ?? false;
  roomStore.allowsRoomAI =
    source === "custom" &&
    params.allowRoomAI !== false &&
    !params.training &&
    !params.singlePlayer &&
    isCustomAIRoom(params.passWd);
  roomStore.pairLocked = source === "harness-host";
  roomStore.deferDeckUpload = params.deferDeckUpload ?? false;
  roomStore.allowSpectatorSwitch = params.allowSpectatorSwitch !== false;
  connectionStore.set("initializing");
  let initialized = false;
  try {
    await initializeApp();
    initialized = true;
    if (token !== attempt) return false;
    if (!replay && !navigator.onLine)
      throw new Error(i18next.t("Errors:Offline"));
    let conn: WebSocketStream;
    if (replay) {
      // A rejected or cancelled import must not put the next live game in replay mode.
      replayStore.beginReplay();
      conn = initReplaySocket(params.replayData);
    } else {
      live = {
        source,
        rematch: params.rematch,
        customOnConnected: params.customOnConnected,
        ip: params.ip,
        player: params.player,
        passWd: params.passWd,
        game: "waiting",
        pendingChats: new Set(),
        turns: [],
        background: false,
      };
      conn = initSocket({
        ...params,
        duel: live,
        onState: (state, message, kind) => {
          if (token !== attempt) return;
          if (state === "open") connectionStore.set("joining");
          else transportFailure(state, message, kind);
        },
      });
    }
    consume(conn, token, source);
    connectionStore.set(replay ? "idle" : "connecting");
    if (!replay) {
      // 先启动消息消费再等待入房，否则 joined 和服务器错误无法被处理。
      await conn.opened;
      if (token !== attempt) return false;
      await waitForRoom(conn, token);
      if (token === attempt) connectionStore.set("connected");
    } else await waitForReplayStart(conn, token);
    // 即使网络连接成功，被用户取消或新连接替代的请求也不能触发页面跳转。
    return token === attempt;
  } catch (error) {
    if (token !== attempt) return false;
    if (!initialized) {
      // 尚未建立连接，初始化提示已经记录这次失败，避免关闭后再次显示同一错误。
      if (params.handshake) closeConnection();
      else disconnectSession();
      throw error;
    }
    if (!replay) failLive("ws_error");
    activeConnection?.close();
    matStore.stopClock();
    connectionStore.set(
      "error",
      error instanceof Error
        ? error.message
        : i18next.t("Match:ConnectionFailed"),
    );
    throw error;
  } finally {
    params.signal?.removeEventListener("abort", abort);
  }
};

export function queuedRoomEnd() {
  return live?.terminalPacket?.proto === STOC_DUEL_END;
}

export function customRoomResult() {
  if (
    !live?.rematch ||
    !roomStore.rules ||
    roomStore.localSeat === undefined ||
    !["private", "custom"].includes(live.source) ||
    roomStore.isSinglePlayer ||
    trainingStore.session ||
    replayStore.isReplay
  )
    return;
  const { ip, player, passWd, rematch, source, customOnConnected } = live;
  const previous: PreviousRoom = {
    host: roomStore.isHost,
    rules: { ...roomStore.rules },
    peers: roomStore.players.flatMap((peer, i) =>
      peer?.name && i !== roomStore.localSeat ? [peer.name] : [],
    ),
  };
  const params = {
    ip,
    player,
    passWd,
    rematch,
    source,
    customOnConnected,
    allowRoomAI: roomStore.allowsRoomAI,
    allowSpectatorSwitch: roomStore.allowSpectatorSwitch,
    deferDeckUpload: roomStore.deferDeckUpload,
  };
  // A single can be dismissed before DUEL_END. SRVPro may still be
  // finishing its replay for up to five seconds after WIN.
  const joinAfter = queuedRoomEnd() ? 0 : Date.now() + 5000;
  return { previous, params, joinAfter };
}

export type RoomResult = NonNullable<ReturnType<typeof customRoomResult>>;

async function nextPassword(room: RoomResult, signal: AbortSignal) {
  const {
    previous,
    params: { passWd, ip, rematch },
  } = room;
  if (rematch.kind === "private") {
    const user = accountStore.user;
    if (user?.id !== rematch.accountId) throw new Error("Account changed");
    const secret = await getUserU16Secret(user.token, signal);
    if (user !== accountStore.user) throw new Error("Account changed");
    return rematch.encode(secret);
  }
  if (!previous.host && rematch.kind === "listed") {
    const list = await fetchMenu(ip, signal, "L");
    if (!list.includes(waitingTitle(passWd))) return;
  }
  return passWd;
}

function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener("abort", finish, { once: true });
  });
}

// One owner across menu queries, secret refresh, socket attempts and backoff.
// An unrelated connectSrvpro or a lobby exit cancels the entire sequence.
export async function returnToRoom(room: RoomResult) {
  if (returning) return false;
  const { previous, params } = room;
  const request = { room, controller: new AbortController() };
  returning = request;
  connectionStore.returningToRoom = true;
  const { signal } = request.controller;
  const timer = setTimeout(() => {
    if (returning !== request) return;
    request.controller.abort();
    closeConnection();
  }, 60_000);
  try {
    resetUniverse();
    const delay = room.joinAfter - Date.now();
    if (delay > 0) await pause(delay, signal);
    const limit = previous.host ? 5 : 16;
    for (let index = 0; !signal.aborted && index < limit; index++) {
      if (index || (!previous.host && params.rematch.kind === "named"))
        await pause(previous.host ? 1800 : 3000, signal);
      if (signal.aborted) break;
      try {
        const passWd = await nextPassword(room, signal);
        if (signal.aborted) break;
        if (!passWd) continue;
        const joined = await connectSrvpro({
          ...params,
          passWd,
          handshake: new RematchHandshake(previous),
        });
        if (
          joined &&
          !signal.aborted &&
          (params.rematch.kind !== "private" ||
            accountStore.user?.id === params.rematch.accountId)
        )
          return true;
        break;
      } catch {
        if (signal.aborted) break;
        // The old room can still exist, or the host may be saving a replay.
        closeConnection();
      }
    }
    if (returning !== request) return false;
    closeConnection();
    throw new Error(i18next.t("WaitRoom:RematchFailed"));
  } finally {
    clearTimeout(timer);
    if (returning === request) {
      returning = undefined;
      connectionStore.returningToRoom = false;
    }
  }
}
