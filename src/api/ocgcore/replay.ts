import type { YGOProMsgReloadField } from "ygopro-msg-encode";
import { readYrp3dPackets } from "ygopro-yrp3d-encode";

import { DESCRIPTION_LIMIT } from "../releasedCardCodeMap";
import { chainCardLocation, decodeGame } from "./ocgAdapter/decodeGame";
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
  MSG_UPDATE_CARD,
  MSG_UPDATE_DATA,
  MSG_WAITING,
} from "./ocgAdapter/protoDecl";
import { ygopro } from "./protocol";
import { gameMessageHasPossibleReleasedCard } from "./replayReleasedCards";

export type ReplayChainSources = ReadonlyMap<
  number,
  YGOProMsgReloadField["chains"]
>;

export type ReplayShuffleUpdates = ReadonlyMap<number, readonly Uint8Array[]>;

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
    private readonly selectPlace?: boolean,
    readonly chainSources?: ygopro.CardLocation[],
    private readonly shuffleUpdates?: readonly Uint8Array[],
  ) {}

  decodeShuffleUpdates() {
    return this.shuffleUpdates?.map(decodeGame);
  }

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

function findSelectHintConsumers(records: ReturnType<typeof readYrp3dPackets>) {
  const pending = new Map<number, number>();
  const consumers = new Map<number, boolean>();
  for (const [index, { type, payload }] of records.entries()) {
    if (
      type === MSG_HINT &&
      payload[0] === ygopro.StocGameMessage.MsgHint.HintType.HINT_SELECTMSG
    )
      pending.set(payload[1], index);
    else if (consumesSelectHint.has(type)) {
      // SELECT_SUM puts its mode before the selecting player.
      const player = payload[type === MSG_SELECT_SUM ? 1 : 0];
      const hint = pending.get(player);
      if (hint !== undefined) consumers.set(hint, type === MSG_SELECT_PLACE);
      pending.clear();
    } else if (
      type !== MSG_WAITING &&
      type !== MSG_UPDATE_CARD &&
      type !== MSG_UPDATE_DATA
    ) {
      // If the engine auto-selected a place, a later action starts a new prompt window.
      pending.clear();
    }
  }
  return consumers;
}

interface ReplayHintLookup {
  hasCard: (code: number) => boolean;
  hasDescription: (word: number) => boolean;
  hasSystemString: (id: number) => boolean;
}

function selectionHintKind(
  word: number,
  place: boolean | undefined,
  lookup: ReplayHintLookup,
) {
  // The engine hides the password with -1 when the opponent places a face-down card.
  if (word === -1) return true;
  if (word <= 0 || place === false) return false;
  // A low password can name a real card. Keep a system string if no such card exists.
  if (word <= DESCRIPTION_LIMIT)
    return (
      (place === true || !lookup.hasSystemString(word)) && lookup.hasCard(word)
    );
  if (place === true) return true;
  // A partial recording or an automated placement can omit the consuming prompt.
  // Recognizable strings need no changelog. Leave other words ambiguous until mapping.
  return lookup.hasDescription(word) ? false : undefined;
}

export function prepareReplayTimeline(
  data: ArrayBuffer,
  lookup: ReplayHintLookup,
  chainSources?: ReplayChainSources,
  shuffleUpdates?: ReplayShuffleUpdates,
) {
  const records = readYrp3dPackets(new Uint8Array(data)).filter(
    (record) => record.type !== 231,
  );
  const consumers = findSelectHintConsumers(records);
  const names: (string | undefined)[] = [];
  let hasPossibleReleasedCard = false;
  const frames = records.map((record, index) => {
    const bytes = new Uint8Array(1 + record.payload.length);
    bytes[0] = record.type;
    bytes.set(record.payload, 1);
    const message = decodeGame(bytes);
    const hint = message.gameMsg === "hint" ? message.hint : undefined;
    if (
      hint?.hint_type === ygopro.StocGameMessage.MsgHint.HintType.HINT_SELECTMSG
    )
      hint.selectPlace = selectionHintKind(
        hint.hint_data,
        consumers.get(index),
        lookup,
      );
    names.push(duelMessageName(message));
    hasPossibleReleasedCard ||= gameMessageHasPossibleReleasedCard(message);
    const frame = new ReplayFrame(
      bytes,
      hint?.selectPlace,
      chainSources?.get(index)?.map(chainCardLocation),
      shuffleUpdates?.get(index),
    );
    for (const update of frame.decodeShuffleUpdates() ?? [])
      hasPossibleReleasedCard ||= gameMessageHasPossibleReleasedCard(update);
    return frame;
  });
  return { frames, names, hasPossibleReleasedCard };
}

type ReplayTimeline = ReturnType<typeof prepareReplayTimeline>;

export interface ReplayPlaybackInput extends ReplayTimeline {
  resolveCode: (code: number) => number;
}
