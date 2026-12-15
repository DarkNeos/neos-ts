import { YGOProMsgNewTurn } from "ygopro-msg-encode";

import type { ygopro } from "@/api/ocgcore/protocol";

import { YgoProPacket } from "../api/ocgcore/ocgAdapter/packet.ts";
import type { SpectatorHistory } from "./spectatorHistory.ts";

interface OriginalDuel {
  mode: number;
  selfType: number;
  players: string[];
  perspective: number;
}

/** SrvPro checks the opening deck, then sends the current field as a synthetic start. */
export class DuelResume {
  private joined = false;
  private seated = false;
  private seats = new Set<number>();
  private uploaded = false;
  private started = false;
  private readonly chats: YgoProPacket[] = [];
  private openingTurn?: YgoProPacket;
  private turn?: { player: number; packet: YgoProPacket };
  private phase?: YgoProPacket;
  private tagTurn = 0;
  restored = false;

  private readonly original: OriginalDuel;
  private readonly upload: () => void;
  private readonly failure: string;

  constructor(original: OriginalDuel, upload: () => void, failure: string) {
    this.original = original;
    this.upload = upload;
    this.failure = failure;
  }

  // Only release a coherent snapshot. Nothing from a fresh lobby or the duplicate
  // MSG_START belongs in the ongoing game's recording or its ordered handlers.
  accept(packet: YgoProPacket, message: ygopro.YgoStocMsg): YgoProPacket[] {
    const original = this.original;
    switch (message.msg) {
      case "stoc_chat":
        // Skip the pre-join greeting. The server can forward chat (including
        // color-coded player messages) while we wait for REQUEST_FIELD.
        if (this.joined) this.chats.push(packet);
        return [];
      case "stoc_join_game":
        if (this.joined || message.stoc_join_game.mode !== original.mode) break;
        this.joined = true;
        return [];
      case "stoc_type_change":
        if (
          !this.joined ||
          message.stoc_type_change.self_type !== original.selfType
        )
          break;
        this.seated = true;
        return [];
      case "stoc_hs_player_enter": {
        const { pos, name } = message.stoc_hs_player_enter;
        // The server can include spectators in the reconnect roster.
        if (this.seated && pos === 7) return [];
        if (!this.seated || !name || original.players[pos] !== name) break;
        this.seats.add(pos);
        if (!this.uploaded && this.seats.size === original.players.length) {
          this.uploaded = true;
          this.upload();
        }
        return [];
      }
      case "stoc_duel_start":
        if (this.uploaded) return [];
        break;
      case "stoc_game_msg": {
        const game = message.stoc_game_msg;
        if (!this.uploaded) break;
        if (game.gameMsg === "start") {
          if (this.started || game.start.playerType !== original.perspective)
            break;
          this.started = true;
          return [];
        }
        if (!this.started) break;
        if (game.gameMsg === "new_turn") {
          // Koishi sends 0, then 1 on the second player's turn. Only the last
          // marker identifies the current player, even halfway through a turn.
          const { player } = game.new_turn;
          if (player !== 0 && player !== 1) break;
          if (original.mode === 2) {
            // TagDuel.RequestField starts at side 0 and reports turn_count mod 4.
            if (this.tagTurn >= 4 || player !== this.tagTurn % 2) break;
            this.tagTurn++;
          } else if (this.turn) {
            if (this.turn.player !== 0 || player !== 1) break;
            this.openingTurn = this.turn.packet;
          }
          this.turn = { player, packet };
          this.phase = undefined;
          return [];
        }
        // The adapter maps unsupported phase bits to PhaseType.UNKNOWN (0).
        if (
          game.gameMsg === "new_phase" &&
          this.turn &&
          game.new_phase.phase_type
        ) {
          this.phase = packet;
          return [];
        }
        if (game.gameMsg === "reload_field" && this.turn && this.phase) {
          this.restored = true;
          return [this.turn.packet, this.phase, packet];
        }
        break;
      }
    }
    throw new Error(this.failure);
  }

  // Active partner for each engine side. The second team starts on its
  // second seat. RequestField omits TAG_SWAP during a reconnect.
  get tagPartners(): [boolean, boolean] | undefined {
    if (!this.restored || !this.tagTurn) return;
    return this.partnersAt(this.tagTurn);
  }

  private partnersAt(turn: number): [boolean, boolean] {
    const position = ((turn - 1) % 4) + 1;
    return [position >= 3, position === 1 || position === 4];
  }

  // Freeze the received turns before recording this frame. The old queue
  // may have been cancelled after receipt but before NEW_TURN was displayed.
  reconcileTurns(
    packets: YgoProPacket[],
    received: readonly YgoProPacket[],
    displayed: number,
  ) {
    const recording = this.freshPackets(packets, received);
    const chat = this.restored ? this.chats.splice(0) : [];
    const display = [...chat, ...received.slice(displayed), ...recording];
    // Only the reconstructed turns precede the snapshot phase. Later turns in
    // the same frame carry their own TAG_SWAP packets.
    const partners: [boolean, boolean][] = [];
    if (this.tagTurn && this.phase) {
      const count = recording.indexOf(this.phase);
      for (let i = 1; i <= count; ++i)
        partners.push(this.partnersAt(received.length + i));
      if (count === 0) partners.push(this.partnersAt(this.tagTurn));
    }
    return { recording, display, partners };
  }

  private freshPackets(
    packets: YgoProPacket[],
    received: readonly YgoProPacket[],
  ) {
    const turn = this.turn;
    if (!this.restored || !turn || packets[0] !== turn.packet) return packets;
    if (!this.tagTurn) {
      // A disconnect can precede the opening NEW_TURN. Both markers then
      // represent turns missing from the live session and its recording.
      if (!received.length && this.openingTurn)
        return [this.openingTurn, ...packets];
      return turn.player === received.at(-1)?.exData[1]
        ? packets.slice(1)
        : packets;
    }

    // A partner can play while this seat is away. Use the shortest forward
    // distance in the four-turn cycle, including when the cycle wraps.
    const turnCount = received.length;
    const advance =
      turnCount === 0 ? this.tagTurn : (this.tagTurn - (turnCount % 4) + 4) % 4;
    if (!advance) return packets.slice(1);
    const missed = Array.from({ length: advance - 1 }, (_, offset) => {
      const data = new YGOProMsgNewTurn()
        .fromPartial({ player: (turnCount + offset) % 2 })
        .toPayload();
      return new YgoProPacket(data.length + 1, turn.packet.proto, data);
    });
    return [...missed, ...packets];
  }
}

// Keep packet identity until dispatch. Only unconsumed chat needs to cross
// the reconnect boundary, as zone queries supersede the old card animations.
export class LiveFrame extends MessageEvent<YgoProPacket[]> {
  private readonly pendingChats: Set<YgoProPacket>;
  readonly onRestored?: () => void;
  readonly history?: SpectatorHistory;

  constructor(
    packets: YgoProPacket[],
    pendingChats: Set<YgoProPacket>,
    onRestored?: () => void,
    history?: SpectatorHistory,
  ) {
    super("message", { data: packets });
    this.pendingChats = pendingChats;
    this.onRestored = onRestored;
    this.history = history;
  }

  chatDelivered(packet: YgoProPacket) {
    this.pendingChats.delete(packet);
  }
}
