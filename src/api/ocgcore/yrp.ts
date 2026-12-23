import { decompress } from "@cjser/lzma1";
import { DUEL_TAG_MODE, YGOProYrp } from "ygopro-yrp-encode";

import i18next from "../../infra/i18n.ts";
import type { ReplayDeck } from "./replayDecks";

export const MAX_YRP_SIZE = 16 * 1024 * 1024;

export function isYrp(data: ArrayBuffer) {
  if (data.byteLength < 4) return false;
  return [0x31707279, 0x32707279].includes(
    new DataView(data).getUint32(0, true),
  );
}

/** 库允许部分计数和响应被截断；入口先校验边界，不读取卡号或业务字段。 */
function validateBody(body: Uint8Array, flags: number, decksOnly: boolean) {
  const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
  let offset = (flags & 2 ? 160 : 80) + 16;
  const requireBytes = (length: number) => {
    if (offset + length > body.length)
      throw new Error(i18next.t("Errors:Records"));
  };
  requireBytes(0);
  if (flags & 8) {
    requireBytes(2);
    const length = view.getUint16(offset, true);
    offset += 2;
    requireBytes(length);
    offset += length;
  } else {
    for (let pack = 0; pack < (flags & 2 ? 8 : 4); pack++) {
      requireBytes(4);
      const count = view.getInt32(offset, true);
      if (count < 0 || count > 500)
        throw new Error(i18next.t("Errors:CardCount"));
      offset += 4;
      requireBytes(count * 4);
      offset += count * 4;
    }
  }
  if (decksOnly) return;
  while (offset < body.length) {
    const length = body[offset++];
    if (!length || length > 64)
      throw new Error(i18next.t("Errors:ActionLength"));
    requireBytes(length);
    offset += length;
  }
}

/** 在 Worker 中调用；先限制并核对解压数据，再交给库读取录像结构。 */
export function parseYrp(data: ArrayBuffer, decksOnly = false): YGOProYrp {
  if (!isYrp(data)) throw new Error(i18next.t("Errors:UnknownFormat"));
  if (data.byteLength < 32) throw new Error(i18next.t("Errors:ReplayHeader"));
  const view = new DataView(data);
  const headerLength = view.getUint32(0, true) === 0x32707279 ? 80 : 32;
  const declaredSize = view.getUint32(16, true);
  const flags = view.getUint32(8, true);
  const isCompressed = (flags & 1) !== 0;
  // 部分未压缩录像不填写正文长度，直接按文件头之后的实际字节数读取。
  const size =
    !isCompressed && declaredSize === 0
      ? data.byteLength - headerLength
      : declaredSize;
  if (
    size <= 0 ||
    size > MAX_YRP_SIZE ||
    data.byteLength < headerLength ||
    data.byteLength > MAX_YRP_SIZE + headerLength
  )
    throw new Error(i18next.t("Errors:DeckSize"));
  let body: Uint8Array = new Uint8Array(data.slice(headerLength));
  if (isCompressed) {
    const compressed = new Uint8Array(13 + body.length);
    compressed.set(new Uint8Array(data, 24, 5));
    new DataView(compressed.buffer).setUint32(5, size, true);
    compressed.set(body, 13);
    body = decompress(compressed);
  }
  if (body.length !== size) throw new Error(i18next.t("Errors:DeckLength"));
  validateBody(body, flags, decksOnly);
  const normalized = new Uint8Array(headerLength + body.length);
  normalized.set(new Uint8Array(data, 0, headerLength));
  normalized.set(body, headerLength);
  const header = new DataView(normalized.buffer);
  header.setUint32(8, flags & ~1, true);
  header.setUint32(16, size, true);
  // 历史服务器卡组附件的 TAG 参数可能为空，提取时以文件头的玩家数为准。
  if (decksOnly && flags & 2) {
    const params = headerLength + 4 * 40 + 12;
    if (params + 4 <= normalized.length) {
      const bytes = new DataView(normalized.buffer);
      bytes.setInt32(
        params,
        bytes.getInt32(params, true) | DUEL_TAG_MODE,
        true,
      );
    }
  }
  const yrp = new YGOProYrp().fromYrp(normalized);
  for (const deck of [
    yrp.hostDeck,
    yrp.tagHostDeck,
    yrp.tagClientDeck,
    yrp.clientDeck,
  ]) {
    if (deck && (deck.main.length > 500 || deck.extra.length > 500))
      throw new Error(i18next.t("Errors:CardCount"));
  }
  return yrp;
}

export function yrpDecks(yrp: YGOProYrp, game: number): ReplayDeck[] {
  const players = [
    { name: yrp.hostName, deck: yrp.hostDeck },
    ...(yrp.isTag
      ? [
          { name: yrp.tagHostName, deck: yrp.tagHostDeck },
          // Names are stored A,B,C,D while TagDuel writes decks A,B,D,C.
          { name: yrp.tagClientName, deck: yrp.clientDeck },
        ]
      : []),
    {
      name: yrp.clientName,
      deck: yrp.isTag ? yrp.tagClientDeck : yrp.clientDeck,
    },
  ];
  return players.flatMap(({ name, deck }, index) => {
    if (!deck) return [];
    const player =
      name || i18next.t("ReplayModal:Player", { number: index + 1 });
    return [
      {
        player,
        game,
        deckName: i18next.t("ReplayModal:DeckName", { game, player }),
        main: deck.main.filter(Boolean),
        extra: deck.extra.filter(Boolean),
        side: [],
        complete: deck.main.every(Boolean) && deck.extra.every(Boolean),
        expectedMain: deck.main.length,
        expectedExtra: deck.extra.length,
      },
    ];
  });
}
