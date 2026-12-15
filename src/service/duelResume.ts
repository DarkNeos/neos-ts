import type { YgoProPacket } from "@/api/ocgcore/ocgAdapter/packet";
import type { ygopro } from "@/api/ocgcore/protocol";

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
  private turn?: { player: number; packet: YgoProPacket };
  private phase?: YgoProPacket;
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

  // Recording can be ahead of the animation queue. Suppress only the synthetic
  // marker already seen by this consumer, never a later turn in the same frame.
  withoutRepeatedTurn(packets: YgoProPacket[], currentPlayer?: number) {
    const turn = this.turn;
    return turn && turn.player === currentPlayer
      ? packets.filter((packet) => packet !== turn.packet)
      : packets;
  }
}

// The resume boundary may fall in the middle of one WebSocket frame.
export class ResumeFrame extends MessageEvent<YgoProPacket[]> {
  readonly onRestored: () => void;

  constructor(packets: YgoProPacket[], onRestored: () => void) {
    super("message", { data: packets });
    this.onRestored = onRestored;
  }
}
