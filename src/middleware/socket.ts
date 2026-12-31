/*
 * Socket中间件
 *
 * 所有长连接/Websocket相关的逻辑都应该收敛在这里。
 *
 * */
import { adaptStoc } from "@/api/ocgcore/ocgAdapter/adapter";
import { YgoProPacket } from "@/api/ocgcore/ocgAdapter/packet";
import {
  CTOS_RESPONSE,
  CTOS_UPDATE_DECK,
  MSG_NEW_TURN,
  MSG_START,
  MSG_WIN,
  STOC_CHAT,
  STOC_DUEL_END,
  STOC_GAME_MSG,
} from "@/api/ocgcore/ocgAdapter/protoDecl";
import type { ReplayPlaybackInput } from "@/api/ocgcore/replay";
import { socketOwner } from "@/container/compat";
import { LocalReplayStream, WebSocketStream } from "@/infra";
import { failLive } from "@/infra/diagnostics";
import i18next from "@/infra/i18n";
import type { SocketState } from "@/infra/stream";
import { type DuelResume, LiveFrame } from "@/service/duelResume";
import type { RematchHandshake } from "@/service/room/rematch";
import { SpectatorHistory } from "@/service/spectatorHistory";
import { matStore, replayStore, resetDuel, RoomStage } from "@/stores";
import { connectionStore } from "@/stores/connectionStore";
import { resetDuelDialogs } from "@/stores/duelDialogs";

import handleSocketOpen from "../service/onSocketOpen";

export interface LiveDuel {
  winner?: number;
  terminalPacket?: YgoProPacket;
  deck?: Uint8Array<ArrayBuffer>;
  game: "waiting" | "playing" | "finished";
  pendingChats: Set<YgoProPacket>;
  turns: YgoProPacket[];
  background: boolean;
  returnedAt?: number;
}

// A side-deck upload or a later library change must not replace the opening deck.
const duels = new WeakMap<
  WebSocketStream,
  {
    duel: LiveDuel;
    onState: (state: SocketState, message?: string) => void;
  }
>();

// A normal close can precede presentation of a queued MSG_WIN.
export function receivedDuelEnd(conn: WebSocketStream) {
  return duels.get(conn)?.duel.game === "finished";
}

// A match may already have another result or DUEL_END queued behind this WIN.
export function resultHandled(conn: WebSocketStream, packet: YgoProPacket) {
  const duel = duels.get(conn)?.duel;
  if (duel?.terminalPacket === packet) duel.terminalPacket = undefined;
}

export function receivedWinner(conn: WebSocketStream) {
  return duels.get(conn)?.duel.winner;
}

export function initSocket(initInfo: {
  duel: LiveDuel;
  guest?: boolean;
  onPacket?: (packet: YgoProPacket) => void;
  spectate?: boolean;
  resume?: DuelResume;
  handshake?: RematchHandshake;
  onRestored?: () => void;
  ip: string;
  player: string;
  passWd: string;
  customOnConnected?: (conn: WebSocketStream) => void;
  onState: (
    state: SocketState,
    message?: string,
    kind?: "ws_timeout" | "dispatch_error",
  ) => void;
}): WebSocketStream {
  const { ip, player, passWd, customOnConnected } = initInfo;
  const { duel, resume } = initInfo;
  let handshake = initInfo.handshake;
  const pending: YgoProPacket[] = [];
  const history = initInfo.spectate ? new SpectatorHistory() : undefined;
  const conn = new WebSocketStream(
    ip,
    (conn, _event) => {
      handleSocketOpen(conn, ip, player, passWd);
      customOnConnected && customOnConnected(conn);
    },
    initInfo.onState,
    (event) => {
      const container = socketOwner(conn);
      if (!container) return;
      const restoring = resume && !resume.restored;
      let raw = YgoProPacket.deserialize(event.data);
      if (handshake) {
        for (const packet of raw) handshake.accept(adaptStoc(packet));
        pending.push(...raw);
        if (pending.length > 128) throw new Error("Incomplete room handshake");
        if (!handshake.confirmed) return;
        raw = pending.splice(0);
        handshake = undefined;
      }
      const packets = restoring
        ? raw.flatMap((packet) =>
            resume.restored
              ? [packet]
              : resume.accept(packet, adaptStoc(packet)),
          )
        : raw;
      if (!packets.length) return;
      const frame = restoring
        ? resume.reconcileTurns(packets, duel.turns, matStore.turnCount)
        : undefined;
      const display = frame
        ? [...duel.pendingChats, ...frame.display]
        : packets;
      for (const packet of display) {
        if (packet.proto === STOC_CHAT) duel.pendingChats.add(packet);
      }
      for (const [index, packet] of (frame?.recording ?? packets).entries()) {
        initInfo.onPacket?.(packet);
        if (conn.cancelled) return;
        const partners = frame?.partners[index];
        if (partners && !replayStore.isReplay)
          replayStore.restoreTagPartners(partners);
        if (packet.proto === STOC_GAME_MSG) {
          if (packet.exData[0] === MSG_START) {
            duel.game = "playing";
            duel.terminalPacket = undefined;
            duel.winner = undefined;
            // A match reuses its socket and opening deck across games.
            duel.turns = [];
            duel.background = false;
            duel.returnedAt = undefined;
          }
          if (packet.exData[0] === MSG_NEW_TURN) duel.turns.push(packet);
          // A surrender request may be declined. Only a server result ends play.
        }
        const hasWinner =
          packet.proto === STOC_GAME_MSG && packet.exData[0] === MSG_WIN;
        if (hasWinner || packet.proto === STOC_DUEL_END) {
          duel.game = "finished";
          duel.terminalPacket = packet;
          if (hasWinner) duel.winner = packet.exData[1];
          // A result can arrive while the consumer awaits a player response.
          // Cancel that dialog without sending, then drain the queue in order.
          if (
            [1, 2].includes(container.context.matStore.selfType) &&
            !replayStore.isReplay
          )
            container.context.scope.reset("result");
        }
        if (!initInfo.guest && !replayStore.isReplay)
          replayStore.record(packet);
        history?.received(packet);
      }
      return new LiveFrame(
        display,
        duel.pendingChats,
        frame ? initInfo.onRestored : undefined,
        history,
      );
    },
  );
  duels.set(conn, { duel, onState: initInfo.onState });
  return conn;
}

export function initReplaySocket(input: ReplayPlaybackInput): WebSocketStream {
  replayStore.setTimeline(input.names);
  return new LocalReplayStream(input, () => {
    resetDuel();
    replayStore.game = 0;
  }) as unknown as WebSocketStream;
}

export function sendSocketData(
  conn: WebSocketStream,
  payload: Uint8Array<ArrayBuffer>,
) {
  const container = socketOwner(conn);
  if (!container || conn.cancelled) return false;
  const { scope, matStore, roomStore, headless } = container.context;
  if (container.allowSend && !container.allowSend(payload[2])) return false;
  if (!navigator.onLine) {
    if (!headless) connectionStore.offline = true;
    return false;
  }
  const live = duels.get(conn);
  const fail = (state: "closed" | "error", message: string) => {
    // Only the live session knows whether a queued result still needs dispatch.
    if (live) live.onState(state, message);
    else {
      conn.close();
      failLive(state === "closed" ? "ws_closed" : "ws_error", conn);
      replayStore.archive();
      resetDuelDialogs(true);
      matStore.stopClock();
      connectionStore.set(
        state === "closed" ? "disconnected" : "error",
        message,
      );
    }
    return false;
  };
  if (conn.ws.readyState !== WebSocket.OPEN)
    return fail("closed", i18next.t("Errors:NotSent"));
  const owner = scope.version;
  try {
    conn.ws.send(payload);
  } catch {
    return fail("error", i18next.t("Errors:Send"));
  }
  try {
    if (
      live &&
      payload[2] === CTOS_UPDATE_DECK &&
      roomStore.stage === RoomStage.WAITING
    )
      live.duel.deck = payload.slice();
    if (payload[2] === CTOS_RESPONSE && owner === scope.version) {
      matStore.stopClock();
      if (owner === scope.version) matStore.clearPhaseCommands();
    }
  } catch {
    // WebSocket.send 已成功，后续清理失败不能让调用方再次提交同一响应。
    if (owner === scope.version) {
      try {
        fail("error", i18next.t("Errors:Sent"));
      } catch (error) {
        console.warn("Could not report post-send cleanup failure", error);
      }
    }
  }
  return true;
}

export function closeSocket(conn: WebSocketStream) {
  conn.close();
}
