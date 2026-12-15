import type { YgoProPacket } from "../api/ocgcore/ocgAdapter/packet.ts";
import {
  MSG_NEW_PHASE,
  MSG_START,
  MSG_WIN,
  STOC_GAME_MSG,
} from "../api/ocgcore/ocgAdapter/protoDecl.ts";

// MC streams match history without a snapshot or an end-of-history marker.
// The receiver and dispatcher share packet identities, even across frames.
export class SpectatorHistory {
  private tail?: YgoProPacket;
  private nextStart?: YgoProPacket;
  private phases = 0;
  private catchingUp = false;
  private closeResult?: () => void;

  received(packet: YgoProPacket) {
    if (packet.proto !== STOC_GAME_MSG) return;
    this.tail = packet;
    if (packet.exData[0] === MSG_NEW_PHASE) this.phases++;
    if (packet.exData[0] === MSG_START) {
      this.nextStart = packet;
      // A later frame may arrive while the previous game's result is open.
      this.closeResult?.();
      this.closeResult = undefined;
    }
  }

  before(packet: YgoProPacket, closeResult: () => void) {
    const id = packet.exData[0];
    if (packet === this.nextStart) this.nextStart = undefined;
    if (id === MSG_NEW_PHASE) this.phases--;
    if (id === MSG_WIN) {
      // Only a later start proves that this result belongs to a past game.
      this.catchingUp = !!this.nextStart;
      if (!this.catchingUp) this.closeResult = closeResult;
    } else if (id !== MSG_START && (this.nextStart || this.phases >= 2)) {
      // Slow links can deliver another burst after the queue first drained.
      // Two pending phase boundaries put a complete phase ahead of the board.
      this.catchingUp = true;
    }
    return this.catchingUp;
  }

  after(packet: YgoProPacket) {
    this.closeResult = undefined;
    if (packet === this.tail) {
      this.tail = undefined;
      this.catchingUp = false;
    } else if (packet.exData[0] === MSG_START) {
      // Include the backlog accumulated during the normal opening delay.
      this.catchingUp = true;
    }
    return this.catchingUp;
  }
}
