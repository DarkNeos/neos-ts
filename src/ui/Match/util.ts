import i18next from "i18next";
import { subscribe } from "valtio";

import { type Arena, getUserU16Secret, match } from "@/api";
import type { ReplayPlaybackInput } from "@/api/ocgcore/replay";
import { getUIContainer, initUIContainer } from "@/container/compat";
import { WebSocketStream } from "@/infra";
import { beginLive, bindLive, failLive, leaveLive } from "@/infra/diagnostics";
import {
  initReplaySocket,
  initSocket,
  type LiveDuel,
} from "@/middleware/socket";
import { DuelResume } from "@/service/duelResume";
import { pollSocketLooper } from "@/service/executor";
import {
  accountStore,
  chatStore,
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

import { initializeApp } from "../Layout/utils";

// 退出或新建连接时递增；资源加载和旧连接回调只能更新所属的当前会话。
let attempt = 0;
let pendingMatch: AbortController | undefined;
let activeConnection: WebSocketStream | undefined;

interface LiveSession extends LiveDuel {
  ip: string;
  player: string;
  passWd: string;
}

let live: LiveSession | undefined;
let resumeTimer: ReturnType<typeof setTimeout> | undefined;

export function disconnectSession() {
  clearTimeout(resumeTimer);
  live = undefined;
  leaveLive();
  attempt += 1;
  pendingMatch?.abort();
  pendingMatch = undefined;
  connectionStore.arena = undefined;
  replayStore.archive();
  activeConnection?.close();
  activeConnection = undefined;
  // 离开或重连时一并清除训练错误和自动准备标记。
  trainingStore.reset();
  resetDuelDialogs();
  matStore.stopClock();
  connectionStore.set("idle");
}

export async function startMatch(arena: Arena) {
  if (connectionStore.phase === "matching") return;
  disconnectSession();
  const token = attempt;
  const user = accountStore.user;
  connectionStore.arena = arena;
  connectionStore.set("matching");
  const current = () => {
    if (token !== attempt) return false;
    if (user === accountStore.user) return true;
    disconnectSession();
    return false;
  };
  const fail = (message: string) => {
    beginLive();
    failLive("other");
    connectionStore.set("error", message);
  };
  if (!user) return fail(i18next.t("Match:SignInFirst"));
  let assigned;
  try {
    const secret = await getUserU16Secret(user.token);
    if (!current()) return;
    pendingMatch = new AbortController();
    assigned = await match(user.username, secret, arena, pendingMatch.signal);
    if (!current()) return;
    if ("conflict" in assigned) {
      const { reason, retryAfter } = assigned;
      return fail(
        [
          i18next.t("Match:Conflict"),
          reason || i18next.t("Match:UnknownMembership"),
          retryAfter
            ? i18next.t("Match:RetryAfter", { seconds: retryAfter })
            : i18next.t("Match:RetryLater"),
        ].join(" "),
      );
    }
  } catch {
    if (current()) fail(i18next.t("Match:MatchFailed"));
    return;
  } finally {
    if (token === attempt) pendingMatch = undefined;
  }
  // connectSrvpro owns both the diagnostic and the visible failure after assignment.
  await connectSrvpro({
    arena,
    ip: assigned.address + ":" + (assigned.port + 1),
    player: user.username,
    passWd: assigned.password,
  }).catch(() => undefined);
}

function canResume(session: LiveSession) {
  return (
    session.game === "playing" &&
    !!session.deck &&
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
  if (
    !window.matchMedia("(display-mode: standalone)").matches &&
    !("standalone" in navigator && navigator.standalone)
  )
    return;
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
  resumeIfNeeded();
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
  if (!kind && live && connectionStore.phase === "connected") {
    // WebKit can deliver the error just after visibilitychange or before focus.
    live.interrupted =
      canResume(live) &&
      (live.background ||
        (live.returnedAt !== undefined &&
          Date.now() - live.returnedAt < 15_000));
  }
  failLive(kind ?? (state === "closed" ? "ws_closed" : "ws_error"));
  replayStore.archive();
  if (
    state !== "closed" ||
    connectionStore.phase === "resuming" ||
    live?.interrupted
  )
    activeConnection?.close();
  resetDuelDialogs(true);
  matStore.stopClock();
  connectionStore.set(
    state === "closed" && !trainingStore.error ? "disconnected" : "error",
    trainingStore.error || message,
  );
  resumeIfNeeded();
}

function consume(conn: WebSocketStream, token: number, replay: boolean) {
  if (!replay) bindLive(conn);
  activeConnection = conn;
  initUIContainer(conn);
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
      error instanceof Error ? error.message : "对局数据处理失败，请返回大厅",
    );
  });
}

function resumeIfNeeded() {
  const session = live;
  if (
    !session?.interrupted ||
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
  if (!deck || players.some((name) => !name)) return;

  session.interrupted = false;
  session.returnedAt = undefined;
  const token = ++attempt;
  activeConnection?.close();
  placeStore.clearAllInteractivity();
  placeStore.startPlaceSelection(1);
  beginLive();
  connectionStore.set("resuming");
  connectionStore.offline = false;
  const failed = i18next.t("Match:RejoinDuel");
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
    consume(conn, token, false);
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
      if (token !== attempt) return finish("已取消连接");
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
      finish("服务器尚未确认加入房间，请检查房间信息后重试");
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
      if (token !== attempt) return finish("已取消回放");
      if (connectionStore.phase === "error")
        return finish(connectionStore.message || "录像启动失败");
      if (replayStore.playbackReady) finish();
    };
    const stopReplay = subscribe(replayStore, inspect, true);
    const stopConnection = subscribe(connectionStore, inspect, true);
    const timer = setTimeout(() => {
      conn.close();
      finish("录像没有完成开局，请重试");
    }, 20_000);
    inspect();
  });
}

/** 建立独立会话并等待服务端确认入房；false 表示该次连接已被取消。 */
export const connectSrvpro = async (params: {
  ip: string;
  player: string;
  passWd: string;
  arena?: Arena;
  spectate?: boolean;
  replay?: boolean;
  replayData?: ReplayPlaybackInput;
  customOnConnected?: (conn: WebSocketStream) => void;
  singlePlayer?: boolean;
  deferDeckUpload?: boolean;
  training?: TrainingSession;
  signal?: AbortSignal;
}): Promise<boolean> => {
  if (params.signal?.aborted) return false;
  disconnectSession();
  // 必须先结束旧会话再保存训练快照，避免旧连接的清理覆盖新状态。
  if (params.training) {
    resetUniverse();
    trainingStore.start(params.training);
  }
  connectionStore.arena = params.arena;
  if (!params.replay) beginLive();
  const token = attempt;
  const abort = () => {
    if (token === attempt) disconnectSession();
  };
  params.signal?.addEventListener("abort", abort, { once: true });
  roomStore.reset();
  chatStore.reset();
  roomStore.localPlayerName = params.player;
  roomStore.enteredWithoutCode = !params.replay && !params.passWd;
  roomStore.isSinglePlayer = params.singlePlayer ?? false;
  roomStore.deferDeckUpload = params.deferDeckUpload ?? false;
  roomStore.requestedAI = !params.replay && /^AI(?:,|#|$)/.test(params.passWd);
  connectionStore.set("initializing");
  let initialized = false;
  try {
    await initializeApp();
    initialized = true;
    if (token !== attempt) return false;
    if (!params.replay && !navigator.onLine)
      throw new Error("当前网络不可用，请联网后重试");
    let conn: WebSocketStream;
    if (params.replay && params.replayData) {
      conn = initReplaySocket(params.replayData);
    } else {
      live = {
        ip: params.ip,
        player: params.player,
        passWd: params.passWd,
        game: "waiting",
        pendingChats: new Set(),
        turns: [],
        background: false,
        interrupted: false,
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
    consume(conn, token, !!params.replay);
    connectionStore.set(params.replay ? "idle" : "connecting");
    if (!params.replay) {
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
      disconnectSession();
      throw error;
    }
    if (!params.replay) failLive("ws_error");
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
