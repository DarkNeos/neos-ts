import type { CardReaderFn, ScriptReaderFn } from "koishipro-core.js";
import type { YGOProYrp } from "ygopro-yrp-encode";

import {
  mayHaveReleasedCode,
  resolveReleasedCardDescription,
} from "../releasedCardCodeMap";
import { decodeGame } from "./ocgAdapter/decodeGame";
import { ygopro } from "./protocol";
import { parseYrp3dRecords } from "./replay";
import type { ReplayDeck } from "./replayDecks";

const HIGH_BIT = 0x80000000;
const CODE_MASK = 0x7fffffff;
const SELECT_CARD_HINT_LIMIT = 10_000;

interface YrpDeckLike {
  main: number[];
  extra: number[];
}

export interface ResolvedYrpDecks {
  hostDeck?: YGOProYrp["hostDeck"];
  tagHostDeck?: YGOProYrp["tagHostDeck"];
  tagClientDeck?: YGOProYrp["tagClientDeck"];
  clientDeck?: YGOProYrp["clientDeck"];
}

function deckHasPossibleReleasedCard(deck?: YrpDeckLike | null): boolean {
  return (
    !!deck &&
    (deck.main.some(mayHaveReleasedCode) ||
      deck.extra.some(mayHaveReleasedCode))
  );
}

/** 判断 YRP 的双方或 TAG 卡组中是否含有可能已转正的临时卡号。 */
export function yrpHasPossibleReleasedCard(yrp: YGOProYrp): boolean {
  return [
    yrp.hostDeck,
    yrp.tagHostDeck,
    yrp.tagClientDeck,
    yrp.clientDeck,
  ].some(deckHasPossibleReleasedCard);
}

function mapCodeList(
  codes: number[],
  resolveCode: (code: number) => number,
): number[] {
  let changed = false;
  const next = codes.map((code) => {
    const resolved = code ? resolveCode(code) : code;
    if (resolved !== code) changed = true;
    return resolved;
  });
  return changed ? next : codes;
}

function mapYrpDeck<T extends YrpDeckLike | null | undefined>(
  deck: T,
  resolveCode: (code: number) => number,
): T {
  if (!deck) return deck;
  const main = mapCodeList(deck.main, resolveCode);
  const extra = mapCodeList(deck.extra, resolveCode);
  if (main === deck.main && extra === deck.extra) return deck;
  return Object.assign(Object.create(Object.getPrototypeOf(deck)), deck, {
    main,
    extra,
  }) as T;
}

/** 按原分区顺序和重复张数替换 YRP 卡组中的已转正正式卡号，保留缺失标记 0。 */
export function resolveYrpDecks(
  yrp: YGOProYrp,
  resolveCode: (code: number) => number,
): ResolvedYrpDecks {
  return {
    hostDeck: mapYrpDeck(yrp.hostDeck, resolveCode),
    tagHostDeck: mapYrpDeck(yrp.tagHostDeck, resolveCode),
    tagClientDeck: mapYrpDeck(yrp.tagClientDeck, resolveCode),
    clientDeck: mapYrpDeck(yrp.clientDeck, resolveCode),
  };
}

export function replayDecksHavePossibleReleasedCard(
  decks: readonly ReplayDeck[],
): boolean {
  return decks.some(deckHasPossibleReleasedCard);
}

export function resolveReplayDecks(
  decks: ReplayDeck[],
  resolveCode: (code: number) => number,
): ReplayDeck[] {
  let changed = false;
  const next = decks.map((deck) => {
    const main = mapCodeList(deck.main, resolveCode);
    const extra = mapCodeList(deck.extra, resolveCode);
    if (main === deck.main && extra === deck.extra) return deck;
    changed = true;
    return { ...deck, main, extra };
  });
  return changed ? next : decks;
}

/** 转换 MSG_ANNOUNCE_CARD (142) 的 4 字节卡号响应，其余响应长度保持不变。 */
export function resolveAnnounceCardResponse(
  response: Uint8Array,
  resolveCode: (code: number) => number,
): Uint8Array {
  if (response.byteLength !== 4) return response;
  const declared = new DataView(
    response.buffer,
    response.byteOffset,
    4,
  ).getUint32(0, true);
  if (!mayHaveReleasedCode(declared)) return response;
  const resolved = resolveCode(declared);
  if (resolved === declared) return response;
  const updated = new Uint8Array(4);
  new DataView(updated.buffer).setUint32(0, resolved, true);
  return updated;
}

/**
 * 为本地内核保留旧临时卡号作为排序键（避免打乱卡组/额外检索的 code 排序），
 * 同时读取正式卡库属性，并将正式卡号写入 alias 以兼容脚本的 IsCode 检查。
 */
export function createReleasedCardReader(
  base: CardReaderFn,
  resolveCode: (code: number) => number,
): CardReaderFn {
  return (code) => {
    const resolved = resolveCode(code);
    if (resolved !== code) {
      const data = base(resolved);
      if (!data) return null;
      return {
        ...data,
        code,
        alias: data.alias || resolved,
      };
    }
    return base(code);
  };
}

const scriptPathPattern = /^(.*\/)?c(\d+)\.lua$/;

/** 将已转正前超先行卡脚本重定向到正式卡脚本，同时兼容 GetID 与硬编码表名。 */
export function createReleasedCardScriptReader(
  base: ScriptReaderFn,
  resolveCode: (code: number) => number,
): ScriptReaderFn {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  return (path) => {
    const match = path.match(scriptPathPattern);
    if (match) {
      const code = Number(match[2]);
      const resolved = resolveCode(code);
      if (resolved !== code) {
        const official = base(`${match[1] ?? ""}c${resolved}.lua`);
        if (official) {
          const text =
            typeof official === "string" ? official : decoder.decode(official);
          const wrapped =
            `if not c${resolved} then c${resolved}=c${code} end\n` +
            `${text}\n` +
            `if c${resolved} and c${resolved}~=c${code} and not c${code}.initial_effect then c${code}.initial_effect=c${resolved}.initial_effect end\n`;
          return encoder.encode(wrapped);
        }
      }
    }
    return base(path);
  };
}

/** 保留高位公开标记，仅对低 31 位卡号执行正式卡号转换。 */
function resolveMaskedCode(
  word: number,
  resolveCode: (code: number) => number,
): number {
  const code = word & CODE_MASK;
  if (!code) return word;
  const resolved = resolveCode(code);
  return resolved === code ? word : ((word & HIGH_BIT) | resolved) >>> 0;
}

function mapMaskedCodeList(
  words: number[],
  resolveCode: (code: number) => number,
): number[] {
  let changed = false;
  const next = words.map((word) => {
    const resolved = resolveMaskedCode(word, resolveCode);
    if (resolved !== word) changed = true;
    return resolved;
  });
  return changed ? next : words;
}

function mapPositiveCode(
  code: number,
  resolveCode: (code: number) => number,
): number {
  return code > 0 ? resolveCode(code) : code;
}

function resolveDuelEvent(
  event: ygopro.StocGameMessage["duelEvent"],
  resolveCode: (code: number) => number,
) {
  if (!event) return event;
  if (event.kind === "card-hint") {
    if (event.type === 2) {
      const value = mapPositiveCode(event.value, resolveCode);
      return value === event.value ? event : { ...event, value };
    }
    if (event.type === 6 || event.type === 7) {
      const value = resolveReleasedCardDescription(event.value, resolveCode);
      return value === event.value ? event : { ...event, value };
    }
  } else if (
    event.kind === "player-hint" &&
    (event.type === 6 || event.type === 7)
  ) {
    const value = resolveReleasedCardDescription(event.value, resolveCode);
    return value === event.value ? event : { ...event, value };
  }
  return event;
}

function resolveHintData(
  hintType: ygopro.StocGameMessage.MsgHint.HintType,
  hintData: number,
  resolveCode: (code: number) => number,
): number {
  const { HintType } = ygopro.StocGameMessage.MsgHint;
  switch (hintType) {
    case HintType.HINT_EFFECT:
    case HintType.HINT_CODE:
    case HintType.HINT_CARD:
      return mapPositiveCode(hintData, resolveCode);
    case HintType.HINT_SELECTMSG:
      // 超过系统文案阈值时，fetchSelectHintMeta 会直接按卡号查询。
      return hintData > SELECT_CARD_HINT_LIMIT
        ? resolveCode(hintData)
        : hintData;
    case HintType.HINT_EVENT:
    case HintType.HINT_OPSELECTED:
      return resolveReleasedCardDescription(hintData, resolveCode);
    default:
      return hintData;
  }
}

/** 规范化回放消息中的已转正正式卡号与效果描述，不修改未命中对象。 */
export function resolveGameMessageCardCodes(
  message: ygopro.StocGameMessage,
  resolveCode: (code: number) => number,
): ygopro.StocGameMessage {
  const duelEvent = resolveDuelEvent(message.duelEvent, resolveCode);
  const withEvent = <T extends ygopro.StocGameMessage>(base: T): T =>
    duelEvent === message.duelEvent ? base : { ...base, duelEvent };

  switch (message.gameMsg) {
    case "update_data": {
      let changed = false;
      const actions = message.update_data.actions.map((action) => {
        const code = mapPositiveCode(action.code, resolveCode);
        const alias = mapPositiveCode(action.alias, resolveCode);
        const overlay_cards = mapCodeList(action.overlay_cards, resolveCode);
        if (
          code === action.code &&
          alias === action.alias &&
          overlay_cards === action.overlay_cards
        )
          return action;
        changed = true;
        return new ygopro.StocGameMessage.MsgUpdateData.Action({
          ...action,
          code,
          alias,
          overlay_cards,
        });
      });
      return withEvent(
        changed
          ? { ...message, update_data: { ...message.update_data, actions } }
          : message,
      );
    }
    case "move": {
      const code = mapPositiveCode(message.move.code, resolveCode);
      return withEvent(
        code === message.move.code
          ? message
          : { ...message, move: { ...message.move, code } },
      );
    }
    case "pos_change": {
      const code = mapPositiveCode(
        message.pos_change.card_info.code,
        resolveCode,
      );
      return withEvent(
        code === message.pos_change.card_info.code
          ? message
          : {
              ...message,
              pos_change: {
                ...message.pos_change,
                card_info: { ...message.pos_change.card_info, code },
              },
            },
      );
    }
    case "set": {
      const code = mapPositiveCode(message.set.code, resolveCode);
      return withEvent(
        code === message.set.code
          ? message
          : { ...message, set: { ...message.set, code } },
      );
    }
    case "swap": {
      const code1 = mapPositiveCode(message.swap.code1, resolveCode);
      const code2 = mapPositiveCode(message.swap.code2, resolveCode);
      return withEvent(
        code1 === message.swap.code1 && code2 === message.swap.code2
          ? message
          : { ...message, swap: { ...message.swap, code1, code2 } },
      );
    }
    case "summoning": {
      const code = mapPositiveCode(message.summoning.code, resolveCode);
      return withEvent(
        code === message.summoning.code
          ? message
          : { ...message, summoning: { ...message.summoning, code } },
      );
    }
    case "sp_summoning": {
      const code = mapPositiveCode(message.sp_summoning.code, resolveCode);
      return withEvent(
        code === message.sp_summoning.code
          ? message
          : { ...message, sp_summoning: { ...message.sp_summoning, code } },
      );
    }
    case "flip_summoning": {
      const code = mapPositiveCode(message.flip_summoning.code, resolveCode);
      return withEvent(
        code === message.flip_summoning.code
          ? message
          : {
              ...message,
              flip_summoning: { ...message.flip_summoning, code },
            },
      );
    }
    case "chaining": {
      const code = mapPositiveCode(message.chaining.code, resolveCode);
      const description =
        message.chaining.description !== undefined
          ? resolveReleasedCardDescription(
              message.chaining.description,
              resolveCode,
            )
          : undefined;
      return withEvent(
        code === message.chaining.code &&
          description === message.chaining.description
          ? message
          : {
              ...message,
              chaining: { ...message.chaining, code, description },
            },
      );
    }
    case "draw": {
      const cards = mapMaskedCodeList(message.draw.cards, resolveCode);
      return withEvent(
        cards === message.draw.cards
          ? message
          : { ...message, draw: { ...message.draw, cards } },
      );
    }
    case "hint": {
      const hint_data = resolveHintData(
        message.hint.hint_type,
        message.hint.hint_data,
        resolveCode,
      );
      return withEvent(
        hint_data === message.hint.hint_data
          ? message
          : { ...message, hint: { ...message.hint, hint_data } },
      );
    }
    case "missed_effect":
    case "match_kill": {
      const code = mapPositiveCode(message.code, resolveCode);
      return withEvent(code === message.code ? message : { ...message, code });
    }
    case "tag_swap": {
      const top = resolveMaskedCode(message.top, resolveCode);
      const hand = mapMaskedCodeList(message.hand, resolveCode);
      const extra = mapMaskedCodeList(message.extra, resolveCode);
      return withEvent(
        top === message.top && hand === message.hand && extra === message.extra
          ? message
          : { ...message, top, hand, extra },
      );
    }
    case "shuffle_hand_extra": {
      const cards = mapCodeList(message.shuffle_hand_extra.cards, resolveCode);
      return withEvent(
        cards === message.shuffle_hand_extra.cards
          ? message
          : {
              ...message,
              shuffle_hand_extra: { ...message.shuffle_hand_extra, cards },
            },
      );
    }
    case "shuffle_deck": {
      const op = message.shuffle_deck.deckOperation;
      if (op?.kind !== "top") return withEvent(message);
      const code = mapPositiveCode(op.code, resolveCode);
      return withEvent(
        code === op.code
          ? message
          : {
              ...message,
              shuffle_deck: {
                ...message.shuffle_deck,
                deckOperation: { ...op, code },
              },
            },
      );
    }
    case "confirm_cards": {
      let changed = false;
      const cards = message.confirm_cards.cards.map((card) => {
        const code = mapPositiveCode(card.code, resolveCode);
        if (code === card.code) return card;
        changed = true;
        return { ...card, code };
      });
      return withEvent(
        changed
          ? {
              ...message,
              confirm_cards: { ...message.confirm_cards, cards },
            }
          : message,
      );
    }
    case "reload_field": {
      let changed = false;
      const actions = message.reload_field.actions.map((action) => {
        let chainChanged = false;
        const chain_actions = action.chain_actions.map((chain) => {
          const chain_code = mapPositiveCode(chain.chain_code, resolveCode);
          const effect_description = resolveReleasedCardDescription(
            chain.effect_description,
            resolveCode,
          );
          if (
            chain_code === chain.chain_code &&
            effect_description === chain.effect_description
          )
            return chain;
          chainChanged = true;
          return { ...chain, chain_code, effect_description };
        });
        if (!chainChanged) return action;
        changed = true;
        return { ...action, chain_actions };
      });
      return withEvent(
        changed
          ? { ...message, reload_field: { ...message.reload_field, actions } }
          : message,
      );
    }
    default:
      return withEvent(message);
  }
}

/** 复用同一套消息遍历规则探测单条对局消息是否含有可能的临时卡号。 */
export function gameMessageHasPossibleReleasedCard(
  message: ygopro.StocGameMessage,
): boolean {
  let found = false;
  resolveGameMessageCardCodes(message, (code) => {
    if (mayHaveReleasedCode(code)) found = true;
    return code;
  });
  return found;
}

/** 扫描 YRP3D 消息流，仅在出现可能的临时卡号时才需要请求变更记录。 */
export function yrp3dHasPossibleReleasedCard(buffer: ArrayBuffer): boolean {
  for (const record of parseYrp3dRecords(buffer)) {
    if (record.func === 231) continue;
    const raw = new Uint8Array(1 + record.data.byteLength);
    raw[0] = record.func;
    raw.set(new Uint8Array(record.data), 1);
    try {
      if (gameMessageHasPossibleReleasedCard(decodeGame(raw))) return true;
    } catch {
      // 保留历史录像中单条异常或未知消息的容错，交由正常播放流程处理。
    }
  }
  return false;
}
