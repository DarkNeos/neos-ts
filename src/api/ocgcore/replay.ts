import { readYrp3dPackets } from "ygopro-yrp3d-encode";

import { decodeGame } from "./ocgAdapter/decodeGame";
import { duelMessageName } from "./ocgAdapter/duelEvent";
import {
  MSG_ANNOUNCE_ATTRIB,
  MSG_ANNOUNCE_CARD,
  MSG_ANNOUNCE_NUMBER,
  MSG_ANNOUNCE_RACE,
  MSG_HINT,
  MSG_SELECT_CARD,
  MSG_SELECT_DISFIELD,
  MSG_SELECT_OPTION,
  MSG_SELECT_PLACE,
  MSG_SELECT_SUM,
  MSG_SELECT_TRIBUTE,
  MSG_SELECT_UNSELECT_CARD,
  MSG_START,
} from "./ocgAdapter/protoDecl";
import { ygopro } from "./protocol";
import { gameMessageHasPossibleReleasedCard } from "./replayReleasedCards";

interface ReplayRecord {
  func: number;
  data: ArrayBuffer;
}

export function parseYrp3dRecords(buffer: ArrayBuffer): ReplayRecord[] {
  return readYrp3dPackets(new Uint8Array(buffer)).map(({ type, payload }) => ({
    func: type,
    data: payload.slice().buffer as ArrayBuffer,
  }));
}

/** The stream re-decodes a frame on dispatch so seeking starts from fresh message state. */
class ReplayFrame {
  constructor(
    private readonly data: Uint8Array,
    private readonly selectPlace: boolean,
  ) {}

  decode() {
    const message = decodeGame(this.data);
    if (
      message.gameMsg === "hint" &&
      message.hint.hint_type ===
        ygopro.StocGameMessage.MsgHint.HintType.HINT_SELECTMSG
    ) {
      message.hint.selectPlace = this.selectPlace;
    }
    return message;
  }
}

// These prompts consume the player's pending HINT_SELECTMSG. Only SELECT_PLACE
// interprets it as a password. SELECT_DISFIELD uses an effect description.
const consumesSelectHint = new Set([
  MSG_SELECT_OPTION,
  MSG_SELECT_CARD,
  MSG_SELECT_UNSELECT_CARD,
  MSG_SELECT_PLACE,
  MSG_SELECT_DISFIELD,
  MSG_SELECT_TRIBUTE,
  MSG_SELECT_SUM,
  MSG_ANNOUNCE_CARD,
  MSG_ANNOUNCE_NUMBER,
  MSG_ANNOUNCE_RACE,
  MSG_ANNOUNCE_ATTRIB,
]);

function findPlaceHints(records: ReturnType<typeof readYrp3dPackets>) {
  const pending = new Map<number, number>();
  const placeHints = new Set<number>();
  for (const [index, { type, payload }] of records.entries()) {
    if (type === MSG_START) pending.clear();
    else if (
      type === MSG_HINT &&
      payload[0] === ygopro.StocGameMessage.MsgHint.HintType.HINT_SELECTMSG
    )
      pending.set(payload[1], index);
    else if (consumesSelectHint.has(type)) {
      // SELECT_SUM puts its mode before the selecting player.
      const player = payload[type === MSG_SELECT_SUM ? 1 : 0];
      const hint = pending.get(player);
      if (type === MSG_SELECT_PLACE && hint !== undefined) placeHints.add(hint);
      pending.delete(player);
    }
  }
  return placeHints;
}

export function prepareReplayTimeline(data: ArrayBuffer) {
  const records = readYrp3dPackets(new Uint8Array(data)).filter(
    (record) => record.type !== 231,
  );
  const placeHints = findPlaceHints(records);
  const names: (string | undefined)[] = [];
  let hasPossibleReleasedCard = false;
  const frames = records.map((record, index) => {
    const bytes = new Uint8Array(1 + record.payload.length);
    bytes[0] = record.type;
    bytes.set(record.payload, 1);
    const frame = new ReplayFrame(bytes, placeHints.has(index));
    const message = frame.decode();
    names.push(duelMessageName(message));
    hasPossibleReleasedCard ||= gameMessageHasPossibleReleasedCard(message);
    return frame;
  });
  return { frames, names, hasPossibleReleasedCard };
}

type ReplayTimeline = ReturnType<typeof prepareReplayTimeline>;

export interface ReplayPlaybackInput extends ReplayTimeline {
  resolveCode: (code: number) => number;
}
