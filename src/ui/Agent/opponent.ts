import { v4 as uuid } from "uuid";
import { proxy, subscribe } from "valtio";
import { ChatColor } from "ygopro-msg-encode";

import { ygopro } from "@/api";
import { adaptStoc } from "@/api/ocgcore/ocgAdapter/adapter";
import type { YgoProPacket } from "@/api/ocgcore/ocgAdapter/packet";
import * as wire from "@/api/ocgcore/ocgAdapter/protoDecl";
import { useConfig } from "@/config";
import type { Container } from "@/container";
import {
  currentUIContainer,
  hasUIConnection,
  isCurrent,
  registerGuest,
  removeGuest,
} from "@/container/compat";
import {
  initSocket,
  receivedDuelEnd,
  receivedWinner,
} from "@/middleware/socket";
import { bindOpponent, supportsAgent } from "@/service/duel/agent/bridge";
import type { Answer, DuelAgent } from "@/service/duel/agent/session";
import { pollSocketLooper } from "@/service/executor";
import {
  type Receipt,
  type RoomAction,
  roomActions,
} from "@/service/room/actions";
import { counts, paired, standard } from "@/service/room/pair";
import { reconnectNotice } from "@/service/room/rematch";
import {
  accountStore,
  type IDeck,
  resetUniverse,
  RoomStage,
  roomStore,
} from "@/stores";
import { connectionStore } from "@/stores/connectionStore";
import { deckLibraryStore } from "@/stores/deckLibraryStore";
import { connectSrvpro, disconnectSession } from "@/ui/Match/util";

type Stage =
  | "invited"
  | "hosting"
  | "joining"
  | "waiting"
  | "duel"
  | "finished"
  | "stopped";
type Reason =
  | "Seat"
  | "GuestDeck"
  | "GuestLost"
  | "HostLost"
  | "Expired"
  | "Stopped"
  | "Account"
  | "Unknown";
type Action = Exclude<RoomAction, "start">;
interface Request {
  action: Action;
  requestId: string;
}
type Step = Request | { action: "duel" };
const lease = 60_000;
const id = () => uuid().replaceAll("-", "").slice(0, 8);
export const opponentState = proxy({
  stage: undefined as Stage | undefined,
  reason: undefined as Reason | undefined,
});
let available = () => false;
let current: OpponentMatch | undefined;
let last:
  | {
      sid: string;
      stage: Stage;
      reason?: Reason;
      result: string | null;
      until: number;
    }
  | undefined;
export function configureOpponent(idle: () => boolean, exit: () => void) {
  available = idle;
  returnLobby = exit;
}
export function opponentBusy() {
  return !!current;
}

export function inviteOpponent(deck: IDeck) {
  if (
    current ||
    !supportsAgent() ||
    !available() ||
    !/^\/match\/?$/.test(location.pathname) ||
    hasUIConnection() ||
    !deckLibraryStore.selectedDeck?.main.length ||
    deckLibraryStore.selectingId ||
    !deck.main.length
  )
    return false;
  last = undefined;
  current = new OpponentMatch(deck);
  return true;
}
export function stopOpponent() {
  current?.stop("Stopped");
}
export function leaveOpponent() {
  current?.stop("Stopped", true);
  opponentState.stage = undefined;
  opponentState.reason = undefined;
}

function hostReceiver(
  match: OpponentMatch,
  receive: (p: YgoProPacket) => void,
) {
  const target: { receive?: typeof receive } = { receive };
  match.controller.signal.addEventListener(
    "abort",
    () => {
      target.receive = undefined;
    },
    { once: true },
  );
  return (p: YgoProPacket) => target.receive?.(p);
}
class OpponentMatch {
  readonly inviteId = uuid();
  readonly expiresAt = Date.now() + 120_000;
  readonly owner = accountStore.user;
  private readonly accountId = accountStore.user?.id;
  readonly controller = new AbortController();
  readonly names = ["Player" + id(), "Harness" + id()];
  readonly passWd = "N" + id() + "$" + id();
  readonly deck: IDeck;
  private deadline = this.expiresAt;
  private timer?: ReturnType<typeof setTimeout>;
  private handshake?: ReturnType<typeof setTimeout>;
  private subscriptions: (() => void)[] = [];
  private host?: Container;
  private guest?: Container;
  private bridge?: ReturnType<typeof bindOpponent>;
  private request?: Request & { generation: number };
  private waiter?: (step: Step | null) => void;
  private readySent = false;
  private sessionId?: string;
  private paired = false;
  private terminal = false;
  private started: (number | undefined)[] = [];
  private joined = [false, false];
  agent?: DuelAgent;
  constructor(deck: IDeck) {
    this.deck = {
      deckName: deck.deckName,
      main: [...deck.main],
      extra: [...deck.extra],
      side: [...deck.side],
    };
    opponentState.stage = "invited";
    opponentState.reason = undefined;
    this.subscriptions.push(
      subscribe(
        accountStore,
        () => {
          if (!this.sameAccount()) this.stop("Account");
        },
        true,
      ),
    );
    window.addEventListener("pagehide", () => this.stop("Stopped", true), {
      signal: this.controller.signal,
    });
    this.arm();
  }
  private sameAccount() {
    return (
      this.owner === accountStore.user &&
      this.accountId === accountStore.user?.id
    );
  }
  private arm() {
    clearTimeout(this.timer);
    this.timer = setTimeout(
      () => this.stop("Expired"),
      Math.max(0, this.deadline - Date.now()),
    );
  }
  private live() {
    return (
      current === this &&
      this.sameAccount() &&
      Date.now() < this.deadline &&
      !this.controller.signal.aborted
    );
  }
  pending() {
    if (
      this.sessionId ||
      !this.live() ||
      !/^\/match\/?$/.test(location.pathname) ||
      hasUIConnection() ||
      !available()
    )
      return null;
    return { inviteId: this.inviteId, expiresAt: this.expiresAt };
  }
  create(invite: string) {
    if (this.pending()?.inviteId !== invite || typeof invite !== "string")
      return null;
    this.sessionId = uuid();
    this.heartbeat();
    opponentState.stage = "hosting";
    this.handshake = setTimeout(() => this.stop("Seat"), 35_000);
    void this.open().catch(() => this.stop("HostLost"));
    return { sessionId: this.sessionId };
  }
  heartbeat() {
    this.deadline = Date.now() + lease;
    this.arm();
    return true;
  }
  matches(sid: string, includeFinished = false) {
    if (typeof sid !== "string" || sid !== this.sessionId) return false;
    if (!this.live()) {
      this.stop("Expired");
      return false;
    }
    return includeFinished || !this.terminal;
  }
  private authorized = () => {
    const { guest, host } = this;
    return (
      this.live() &&
      !this.terminal &&
      this.paired &&
      !!guest &&
      !!host &&
      isCurrent(host) &&
      isCurrent(guest) &&
      !host.conn.isClosed() &&
      !guest.conn.isClosed() &&
      !host.conn.cancelled &&
      !guest.conn.cancelled &&
      paired(roomStore, guest.context.roomStore, this.names)
    );
  };
  private async open() {
    const server = useConfig().servers.find((s) => s.name === "koishi");
    if (!server) throw Error();
    const ip = server.ip + ":" + server.port;
    resetUniverse();
    // The UI socket can outlive this match. Do not retain the guest through it.
    const receiveHost = hostReceiver(this, (p) => this.receive(0, p));
    const joined = await connectSrvpro({
      source: "harness-host",
      ip,
      player: this.names[0],
      passWd: this.passWd,
      signal: this.controller.signal,
      deferDeckUpload: true,
      allowSpectatorSwitch: false,
      onPacket: receiveHost,
    });
    if (!this.live()) return;
    const host = currentUIContainer();
    if (!joined || host?.source !== "harness-host")
      return this.stop("HostLost", true);
    this.host = host;
    host.allowSend = (op) =>
      ![wire.CTOS_UPDATE_DECK, wire.CTOS_HS_READY, wire.CTOS_HS_START].includes(
        op,
      ) || this.authorized();
    this.subscriptions.push(
      subscribe(
        connectionStore,
        () => {
          if (
            connectionStore.phase !== "connected" &&
            !receivedDuelEnd(host.conn)
          )
            this.stop("HostLost", true);
        },
        true,
      ),
    );
    const inspect = () => {
      if (
        !this.live() ||
        this.guest ||
        !isCurrent(host) ||
        roomStore.confirmedSingleSeat !== 0 ||
        !roomStore.isHost ||
        roomStore.players[0]?.name !== this.names[0]
      )
        return;
      opponentState.stage = "joining";
      const conn = initSocket({
        ip,
        player: this.names[1],
        passWd: this.passWd,
        guest: true,
        duel: {
          game: "waiting",
          pendingChats: new Set(),
          turns: [],
          background: false,
        },
        onPacket: (p) => this.receive(1, p),
        onState: (state) => {
          if (state !== "open") {
            if (this.terminal) this.stop();
            else this.stop("GuestLost");
          }
        },
      });
      const guest = registerGuest(conn);
      this.guest = guest;
      guest.allowSend = this.authorized;
      this.bridge = bindOpponent(guest, this.authorized);
      this.subscriptions.push(
        subscribe(guest.context.roomStore, this.inspect),
        subscribe(roomStore, this.inspect),
      );
      void pollSocketLooper(guest).catch(() => this.stop("GuestLost"));
    };
    this.subscriptions.push(subscribe(roomStore, inspect));
    inspect();
  }
  // Validate incoming identity changes before a queued dialog can delay dispatch.
  private receive(seat: number, p: YgoProPacket) {
    if (current !== this) return;
    if (p.proto === wire.STOC_GAME_MSG) {
      if (p.exData[0] === wire.MSG_START) {
        const side = p.exData[1];
        if (
          !this.paired ||
          this.started[seat] !== undefined ||
          (side !== 0 && side !== 1) ||
          this.started[1 - seat] === side
        )
          return this.stop("Seat");
        this.started[seat] = side;
      }
      if (p.exData[0] === wire.MSG_WIN && seat === 1) this.finish();
      return;
    }
    if (p.proto === wire.STOC_DUEL_END) {
      if (seat === 1) this.finish();
      return;
    }
    if (p.proto === wire.STOC_REPLAY) return;
    const msg = adaptStoc(p);
    const S = ygopro.StocHsPlayerChange.State;
    switch (msg.msg) {
      case "stoc_join_game":
        if (this.joined[seat] || !standard(msg.stoc_join_game))
          return this.stop("Seat");
        this.joined[seat] = true;
        break;
      case "stoc_type_change":
        if (
          msg.stoc_type_change.self_type !== seat + 1 ||
          msg.stoc_type_change.is_host !== (seat === 0)
        )
          this.stop("Seat");
        break;
      case "stoc_hs_player_enter": {
        const { pos, name } = msg.stoc_hs_player_enter;
        if (name !== this.names[pos]) this.stop("Seat");
        break;
      }
      case "stoc_hs_player_change":
        if (
          ![S.READY, S.NO_READY].includes(msg.stoc_hs_player_change.state) ||
          msg.stoc_hs_player_change.pos > 1
        )
          this.stop("Seat");
        break;
      case "stoc_chat":
        if (
          msg.stoc_chat.player === ChatColor.BABYBLUE &&
          reconnectNotice.test(msg.stoc_chat.msg)
        )
          this.stop("Seat");
        break;
      case "stoc_error_msg": {
        const deck =
          msg.stoc_error_msg.error_type ===
          ygopro.StocErrorMsg.ErrorType.DECKERROR;
        if (seat === 1) this.stop(deck ? "GuestDeck" : "GuestLost");
        else if (!deck || !this.paired) this.stop("HostLost");
        break;
      }
      case "stoc_duel_start":
      case "stoc_select_hand":
      case "stoc_select_tp":
        if (!this.paired) this.stop("Seat");
        break;
      case "stoc_change_side":
      case "stoc_waiting_side":
        this.stop("Seat");
    }
  }
  private inspect = () => {
    const guest = this.guest;
    if (!guest || !this.live() || this.terminal) return;
    const room = guest.context.roomStore;
    if (!paired(roomStore, room, this.names)) {
      if (
        this.paired ||
        (room.rules &&
          roomStore.rules &&
          JSON.stringify(room.rules) !== JSON.stringify(roomStore.rules))
      )
        this.stop("Seat");
      return;
    }
    if (!this.paired) {
      clearTimeout(this.handshake);
      this.paired = true;
      roomStore.pairLocked = false;
      opponentState.stage = "waiting";
    }
    if (!this.authorized()) return;
    if (room.stage === RoomStage.DUEL_START) {
      if (!this.agent) {
        const agent = this.bridge?.start();
        if (!agent) return this.stop("GuestLost");
        this.agent = agent;
        opponentState.stage = "duel";
        void agent.stopped.then(() => {
          if (!this.terminal) this.stop("Unknown");
        });
      }
      this.request = undefined;
      return this.resolve({ action: "duel" });
    }
    const controls = roomActions(guest, this.deck);
    const action = (["ready", "chooseHand", "chooseTurn"] as const).find(
      (a) => (a !== "ready" || !this.readySent) && controls.available(a),
    );
    if (!action) {
      this.request = undefined;
      return;
    }
    if (
      this.request?.action !== action ||
      this.request.generation !== room.choiceGeneration
    )
      this.request = {
        action,
        requestId: uuid(),
        generation: room.choiceGeneration,
      };
    this.resolve({ action, requestId: this.request.requestId });
  };
  private resolve(step: Step | null) {
    this.waiter?.(step);
    this.waiter = undefined;
  }
  wait() {
    if (this.waiter) return Promise.resolve(null);
    return new Promise<Step | null>((resolve) => {
      this.waiter = resolve;
      this.inspect();
    });
  }
  submit(action: Action, requestId: string, value?: string): Receipt {
    this.inspect();
    if (
      !this.authorized() ||
      !this.guest ||
      this.request?.action !== action ||
      this.request.requestId !== requestId
    )
      return "rejected";
    const result = roomActions(this.guest, this.deck).submit(action, value);
    if (result === "unknown") this.stop("Unknown");
    if (result === "submitted") {
      this.request = undefined;
      if (action === "ready") this.readySent = true;
    }
    return result;
  }
  declarations(requestId: number, query: string | number, page?: number) {
    return (
      this.bridge?.declarations(this.agent ?? null, requestId, query, page) ??
      null
    );
  }
  private finish() {
    if (this.terminal) return;
    this.terminal = true;
    opponentState.stage = "finished";
    this.resolve(null);
    this.agent?.stop();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.stop(), 5000);
  }
  status() {
    const winner = this.guest && receivedWinner(this.guest.conn);
    return {
      stage: opponentState.stage!,
      reason: opponentState.reason,
      result:
        winner === undefined
          ? null
          : winner === 2
          ? "draw"
          : this.guest?.context.matStore.isMe(winner)
          ? "win"
          : "loss",
    };
  }
  stop(reason?: Reason, leaving = false) {
    if (current !== this) return;
    current = undefined;
    const playing = this.started.length > 0;
    const host = this.host ?? currentUIContainer();
    const own = host?.source === "harness-host" && isCurrent(host);
    const finished = this.terminal;
    opponentState.stage = finished ? "finished" : "stopped";
    opponentState.reason = finished ? undefined : reason;
    if (this.sessionId)
      last = {
        sid: this.sessionId,
        ...this.status(),
        until: Date.now() + 60_000,
      };
    this.subscriptions.forEach((fn) => fn());
    this.controller.abort();
    clearTimeout(this.timer);
    clearTimeout(this.handshake);
    this.resolve(null);
    this.bridge?.stop();
    this.bridge = undefined;
    this.agent = undefined;
    this.request = undefined;
    this.deck.main = [];
    this.deck.side = [];
    this.deck.extra = [];
    const guest = this.guest;
    this.guest = undefined;
    this.host = undefined;
    if (guest) {
      removeGuest(guest);
      guest.conn.close();
      guest.context.scope.reset();
      guest.context.matStore.reset();
      guest.context.sideStore.reset();
    }
    if (own) {
      host.allowSend = undefined;
      if (!leaving && !playing && !finished) {
        disconnectSession();
        resetUniverse();
        if (location.pathname === "/waitroom") void returnLobby?.();
      }
    }
  }
}
let returnLobby: (() => void) | undefined;

const session = (sid: string) => (current?.matches(sid) ? current : undefined);
export const opponent = Object.freeze({
  pending: () => current?.pending() ?? null,
  create: (invite: string) => current?.create(invite) ?? null,
  status(sid: string) {
    if (current?.matches(sid, true)) return current.status();
    if (last?.sid === sid && last && Date.now() < last.until)
      return { stage: last.stage, reason: last.reason, result: last.result };
    return null;
  },
  deck(sid: string) {
    const d = session(sid)?.deck;
    return d
      ? { main: counts(d.main), extra: counts(d.extra), side: counts(d.side) }
      : null;
  },
  waitForAction: (sid: string) => session(sid)?.wait() ?? Promise.resolve(null),
  ready: (sid: string, id: string) =>
    session(sid)?.submit("ready", id) ?? "rejected",
  chooseHand: (sid: string, id: string, hand: string) =>
    session(sid)?.submit("chooseHand", id, hand) ?? "rejected",
  chooseTurn: (sid: string, id: string, turn: string) =>
    session(sid)?.submit("chooseTurn", id, turn) ?? "rejected",
  observe: (sid: string) => session(sid)?.agent?.observe() ?? null,
  waitForDecision: (sid: string, after?: number) =>
    session(sid)?.agent?.waitForDecision(after) ?? Promise.resolve(null),
  declarations: (sid: string, id: number, q: string | number, page?: number) =>
    session(sid)?.declarations(id, q, page) ?? null,
  act: (sid: string, answer: Answer, expiresAt?: number) =>
    session(sid)?.agent?.act(answer, expiresAt) ?? "rejected",
  heartbeat: (sid: string) => session(sid)?.heartbeat() ?? false,
  stop: (sid: string) => session(sid)?.stop("Stopped"),
});
