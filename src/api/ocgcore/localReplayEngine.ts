import {
  createDuelFromYrp,
  createOcgcoreWrapper,
  type OcgcoreDuel,
  OcgcoreMessageType,
  type ScriptReaderFn,
  SqljsCardReader,
  ZipScriptReader,
} from "koishipro-core.js";
import ocgcoreWasmUrl from "koishipro-core-assets/libocgcore.wasm?url";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import {
  OcgcoreCommonConstants,
  YGOProMsgChainEnd,
  YGOProMsgChainNegated,
  YGOProMsgChainSolved,
  YGOProMsgMove,
  type YGOProMsgReloadField,
  YGOProMsgRetry,
  YGOProMsgShuffleDeck,
  YGOProMsgShuffleHand,
  YGOProMsgShuffleSetCard,
  YGOProMsgStart,
  YGOProMsgUpdateData,
} from "ygopro-msg-encode";
import { ReplayHeader, YGOProYrp } from "ygopro-yrp-encode";
import {
  writeYrp3dPackets,
  type YGOProYrp3dRawPacket,
} from "ygopro-yrp3d-encode";

import {
  mayHaveReleasedCode,
  type ReleasedCardCodeMap,
  resolveReleasedCardCodeFromMap,
} from "../releasedCardCodeMap";
import { CardSources } from "./cardSources";
import { requiresCoreResponse, splitCoreMessages } from "./coreMessages";
import { normalizeShuffleSetCard } from "./ocgAdapter/shuffleSetCard";
import { createPreReleaseScriptReader } from "./preReleaseScripts";
import type { ReplayDeck } from "./replayDecks";
import { encodeReplayNames } from "./replayNames";
import {
  createReleasedCardReader,
  createReleasedCardScriptReader,
  resolveAnnounceCardResponse,
  resolveYrpDecks,
  yrpHasPossibleReleasedCard,
} from "./replayReleasedCards";
import { replayScriptReader, retryWindaFusion } from "./replayScriptHistory";
import { yrp1DuelSeed } from "./replaySeed";
import type { ReplayResources } from "./replayWorker";
import { yrpDecks } from "./yrp";

interface LocalReplayPacket extends YGOProYrp3dRawPacket {
  chainSources?: YGOProMsgReloadField["chains"];
  shuffleUpdates?: Uint8Array[];
}

export function encodeLocalReplay(records: LocalReplayPacket[]) {
  const chainSources = new Map<number, YGOProMsgReloadField["chains"]>();
  const shuffleUpdates = new Map<number, Uint8Array[]>();
  records.forEach((record, index) => {
    if (record.shuffleUpdates) shuffleUpdates.set(index, record.shuffleUpdates);
    if (record.chainSources) chainSources.set(index, record.chainSources);
  });
  return {
    replay: writeYrp3dPackets(records).slice().buffer as ArrayBuffer,
    chainSources,
    shuffleUpdates,
  };
}

export interface RenderYrpOptions {
  /** Diagnostic sampling happens after all refresh records for this batch. */
  observeBatch?: (sample: {
    duel: OcgcoreDuel;
    batch: number;
    response: number;
    record: number;
    messages: Uint8Array[];
    status: number;
    appended: LocalReplayPacket[];
  }) => Promise<void>;
  game?: number;
  loadReleasedCardCodes?: () => Promise<ReleasedCardCodeMap>;
}

export interface RenderedYrp extends ReturnType<typeof encodeLocalReplay> {
  decks: ReplayDeck[];
}

/** 每个 process 批次结束后刷新场地，避免在批次中提前显示最终状态。 */
export async function renderYrp(
  yrp: YGOProYrp,
  original: ArrayBuffer,
  resources: ReplayResources,
  progress: (text: string) => void,
  options: RenderYrpOptions = {},
): Promise<RenderedYrp> {
  const [SQL, scripts] = await Promise.all([
    initSqlJs({ wasmBinary: resources.sqlWasm }),
    ZipScriptReader(...resources.scripts),
  ]);
  const sources = new CardSources(SQL, resources.databases);
  try {
    let releasedCardCodes = resources.releasedCardCodes;
    const ensureReleasedCardCodes = async (): Promise<ReleasedCardCodeMap> => {
      if (releasedCardCodes !== undefined) return releasedCardCodes;
      if (options.loadReleasedCardCodes) {
        progress("正在查询正式卡号变更记录");
        releasedCardCodes = await options.loadReleasedCardCodes();
      } else {
        releasedCardCodes = {};
      }
      return releasedCardCodes;
    };
    const resolveCode = (code: number) =>
      releasedCardCodes
        ? resolveReleasedCardCodeFromMap(code, releasedCardCodes, (target) =>
            sources.hasReleasedCard(target),
          )
        : code;
    if (yrpHasPossibleReleasedCard(yrp)) await ensureReleasedCardCodes();
    const resolvedDecks = resolveYrpDecks(yrp, resolveCode);
    const decks = yrpDecks(
      new YGOProYrp({
        ...yrp,
        ...resolvedDecks,
        header: yrp.header
          ? Object.assign(new ReplayHeader(), yrp.header)
          : undefined,
      }),
      options.game ?? 1,
    );
    const resolveAnnounceResponse = async (
      response: Uint8Array,
    ): Promise<Uint8Array> => {
      if (response.byteLength !== 4) return response;
      const declared = new DataView(
        response.buffer,
        response.byteOffset,
        4,
      ).getUint32(0, true);
      if (!mayHaveReleasedCode(declared)) return response;
      await ensureReleasedCardCodes();
      return resolveAnnounceCardResponse(response, resolveCode);
    };
    const preReleaseCardIds = new Set<number>();
    if (resources.preReleaseScriptsUrl) {
      for (const id of sources.preReleaseScriptCards()) {
        // 已转正并收录在正式卡库的卡片改走正式脚本，避免再请求已下架的超先行 Lua。
        if (resolveCode(id) === id) preReleaseCardIds.add(id);
      }
    }
    const initialScripts = await replayScriptReader(scripts, yrp.header);
    let activeScripts = initialScripts;
    const reader = createPreReleaseScriptReader(
      createReleasedCardScriptReader(
        (path) => activeScripts(path),
        resolveCode,
      ),
      preReleaseCardIds,
      resources.preReleaseScriptsUrl,
      progress,
      resources.preReleaseVersionUrl,
    );
    // 新依赖可能在效果处理中才出现；丢弃未完成的演算，按原种子和响应重新开始。
    while (true) {
      try {
        // 内核保留原临时卡号以维持卡组/额外按 code 排序，数据和脚本通过别名桥接到正式卡。
        const replay = await renderWithScripts(
          yrp,
          original,
          progress,
          SQL,
          sources,
          reader.read,
          reader.assertReady,
          resolveCode,
          resolveAnnounceResponse,
          options.observeBatch,
        );
        if (!("rejected" in replay)) return { ...replay, decks };
        if (activeScripts === initialScripts) {
          activeScripts = await retryWindaFusion(
            initialScripts,
            yrp.header,
            replay.rejected,
            replay.responses,
          );
          if (activeScripts !== initialScripts) continue;
        }
        throw new Error("录像操作与当前内核或脚本不匹配，无法重演");
      } catch (error) {
        if (!(await reader.loadMissing())) throw error;
      }
    }
  } finally {
    sources.close();
  }
}

async function renderWithScripts(
  yrp: YGOProYrp,
  original: ArrayBuffer,
  progress: (text: string) => void,
  SQL: SqlJsStatic,
  sources: CardSources,
  scripts: ScriptReaderFn,
  assertScriptsReady: () => void,
  resolveCode: (code: number) => number,
  resolveAnnounceResponse: (response: Uint8Array) => Promise<Uint8Array>,
  observeBatch?: RenderYrpOptions["observeBatch"],
) {
  const wrapper = await createOcgcoreWrapper({
    locateFile: () => ocgcoreWasmUrl,
  });
  let scriptError = "";
  wrapper.setMessageHandler((_duel, message, type) => {
    if (type === OcgcoreMessageType.ScriptError) scriptError ||= message;
  });
  const baseCardReader = SqljsCardReader(SQL, ...sources.coreBuffers());
  try {
    const cardReader = createReleasedCardReader(
      baseCardReader.apply,
      resolveCode,
    );
    wrapper.setCardReader(cardReader).setScriptReader(scripts);
    for (const deck of [
      yrp.hostDeck,
      yrp.tagHostDeck,
      yrp.tagClientDeck,
      yrp.clientDeck,
    ]) {
      for (const code of [...(deck?.main ?? []), ...(deck?.extra ?? [])]) {
        if (!code) throw new Error("录像含有缺失卡号，无法完整重演");
        if (!cardReader(code))
          throw new Error(`卡片数据库缺少卡号 ${code}，无法重演录像`);
      }
    }
    if (yrp.singleScript && !scripts(`./single/${yrp.singleScript}`))
      throw new Error(`缺少残局脚本 ${yrp.singleScript}，无法重演录像`);
    const replay = new YGOProYrp({
      ...yrp,
      header: yrp.header
        ? Object.assign(new ReplayHeader(), yrp.header)
        : undefined,
      // YRP 的第三副卡组先出场；当前内核库的 clientDeck 参数表示先出场者。
      clientDeck: yrp.isTag ? yrp.tagClientDeck : yrp.clientDeck,
      tagClientDeck: yrp.isTag ? yrp.clientDeck : yrp.tagClientDeck,
    });
    if (replay.header?.id === 0x31707279)
      replay.header.seed = yrp1DuelSeed(replay.header.seed);
    const { duel } = createDuelFromYrp(wrapper, replay);
    try {
      assertScriptsReady();
      const records: LocalReplayPacket[] = [];
      let attachedUpdateCount = 0;
      let outputSize = 0;
      const append = (raw: Uint8Array, shuffle?: LocalReplayPacket) => {
        if (!raw.length) return;
        outputSize += raw.length + 4;
        if (
          records.length + attachedUpdateCount >= 200_000 ||
          outputSize > 128 * 1024 * 1024
        )
          throw new Error("录像消息过多，无法在浏览器中加载");
        if (shuffle) {
          (shuffle.shuffleUpdates ??= []).push(raw);
          attachedUpdateCount++;
        } else records.push({ type: raw[0], payload: raw.slice(1) });
      };
      const start = new YGOProMsgStart();
      start.playerType = 0;
      start.duelRule = (yrp.opt >>> 16) & 0xff;
      start.startLp0 = start.startLp1 = yrp.startLp;
      start.player0 = {
        deckCount: duel.queryFieldCount({ player: 0, location: 1 }),
        extraCount: duel.queryFieldCount({ player: 0, location: 64 }),
      };
      start.player1 = {
        deckCount: duel.queryFieldCount({ player: 1, location: 1 }),
        extraCount: duel.queryFieldCount({ player: 1, location: 64 }),
      };
      append(start.toPayload());
      const teams = yrp.isTag
        ? [
            [yrp.hostName, yrp.tagHostName ?? ""],
            [yrp.tagClientName ?? "", yrp.clientName],
          ]
        : [[yrp.hostName], [yrp.clientName]];
      const activeTag = [false, true];
      records.push({ type: 235, payload: encodeReplayNames(teams, activeTag) });
      const snapshots = new Map<string, Uint8Array>();
      const refresh = (shuffle?: LocalReplayPacket) => {
        for (const player of [0, 1])
          for (const location of [1, 2, 4, 8, 16, 32, 64]) {
            const { cards } = duel.queryFieldCard({
              player,
              location,
              queryFlag: 0xefffff,
              useCache: 0,
            });
            const update = new YGOProMsgUpdateData();
            update.player = player;
            update.location = location;
            update.cards = cards;
            for (const card of cards) {
              // 原生四字节空位转换成显式清除，定位重建时也能清理旧卡。
              if (card.queryLength === 4) card.queryLength = 8;
              // 全量查询在未装备时省略该位。补回后编码为空地址，避免被当作局部更新。
              else if (card.flags)
                card.flags |= OcgcoreCommonConstants.QUERY_EQUIP_CARD;
            }
            const raw = update.toPayload();
            const key = `${player}:${location}`;
            const previous = snapshots.get(key);
            if (
              !previous ||
              raw.length !== previous.length ||
              raw.some((byte, i) => byte !== previous[i])
            ) {
              append(raw, shuffle);
              snapshots.set(key, raw);
            }
          }
      };
      refresh();
      await observeBatch?.({
        duel,
        batch: -1,
        response: 0,
        record: records.length - 1,
        messages: [],
        status: 0,
        appended: records.slice(),
      });
      const { LOCATION_DECK, LOCATION_HAND, LOCATION_EXTRA } =
        OcgcoreCommonConstants;
      const negatedActivations = new Set<number>();
      let response = 0;
      let complete = false;
      playback: for (let batch = 0; batch < 100_000; batch++) {
        const previousCount = records.length;
        const result = duel.process({ noParse: true });
        assertScriptsReady();
        const messages = splitCoreMessages(result.raw);
        let observeSources = false;
        for (const message of messages) {
          if (message[0] === YGOProMsgRetry.identifier)
            return {
              rejected: records
                .filter(({ type }) => requiresCoreResponse(type))
                .slice(-4),
              responses: yrp.responses.slice(
                Math.max(0, response - 4),
                response,
              ),
            };
          append(message);
          const id = message[0];
          if (id === YGOProMsgChainNegated.identifier)
            negatedActivations.add(message[1]);
          if (id === YGOProMsgChainSolved.identifier)
            negatedActivations.delete(message[1]);
          if (id === YGOProMsgChainEnd.identifier) negatedActivations.clear();

          // Shuffling resets card data even when the order repeats.
          if (
            id === YGOProMsgShuffleDeck.identifier ||
            id === YGOProMsgShuffleHand.identifier
          ) {
            const zone =
              id === YGOProMsgShuffleDeck.identifier
                ? LOCATION_DECK
                : LOCATION_HAND;
            snapshots.delete(`${message[1]}:${zone}`);
            observeSources = true;
          }
          if (id === YGOProMsgShuffleSetCard.identifier) {
            // Destinations are omitted for hosts without materials.
            const { cards } = new YGOProMsgShuffleSetCard().fromPayload(
              normalizeShuffleSetCard(message),
            );
            for (const { oldLocation } of cards)
              snapshots.delete(
                `${oldLocation.controller}:${oldLocation.location}`,
              );
            observeSources = true;
          }
          if (id === YGOProMsgMove.identifier) {
            const { code, current } = new YGOProMsgMove().fromPayload(message);
            // Sorting in place clears hidden card data even if the deck query is unchanged.
            if (code === 0 && current.location === LOCATION_DECK)
              snapshots.delete(`${current.controller}:${LOCATION_DECK}`);
            // Materials include their host's zone alongside LOCATION_OVERLAY.
            if (current.location & (LOCATION_DECK | LOCATION_EXTRA))
              observeSources = true;
          }
        }
        const lastMessage = records.length - 1;
        if (scriptError)
          throw new Error(`录像脚本执行失败：${scriptError.slice(0, 240)}`);
        if (messages.some((message) => message[0] === 161)) {
          for (const message of messages)
            if (message[0] === 161)
              activeTag[message[1]] = !activeTag[message[1]];
          append(duel.queryFieldInfo({ noParse: true }).raw);
          records.push({
            type: 235,
            payload: encodeReplayNames(teams, activeTag),
          });
          snapshots.clear();
        }
        // Only a final shuffle can show the batch query before the player steps again.
        const tail =
          records.length > previousCount ? records.at(-1) : undefined;
        refresh(
          tail?.type === YGOProMsgShuffleSetCard.identifier ? tail : undefined,
        );
        if (
          records.length !== previousCount &&
          (observeSources || negatedActivations.size)
        ) {
          // A negated activation can leave the stack without MSG_CHAIN_SOLVED.
          // Keep the empty query too, but only once the batch has produced a frame.
          const { chains } = duel.queryFieldInfo().field;
          for (const index of negatedActivations) {
            if (index <= chains.length) continue;
            negatedActivations.delete(index);
            observeSources = true;
          }
          if (observeSources) {
            const frame = messages.length ? lastMessage : records.length - 1;
            records[frame].chainSources = chains;
          }
        }
        if (records.length !== previousCount || result.status === 2)
          await observeBatch?.({
            duel,
            batch,
            response,
            record: records.length - 1,
            messages,
            status: result.status,
            appended: records.slice(previousCount),
          });
        if (
          result.status === 2 ||
          messages.some((message) => message[0] === 5)
        ) {
          if (response < yrp.responses.length)
            throw new Error("录像提前结束，操作记录与当前内核或脚本不匹配");
          complete = true;
          break;
        }
        for (const message of messages)
          if (requiresCoreResponse(message[0])) {
            const value = yrp.responses[response];
            // 投降或断开时没有内核胜负消息，与原客户端一样在操作记录末尾结束。
            if (!value) {
              complete = true;
              break playback;
            }
            response++;
            duel.setResponse(
              message[0] === 142 ? await resolveAnnounceResponse(value) : value,
            );
          }
        if (batch % 100 === 0) {
          progress(
            `正在本地重演录像：${Math.min(response, yrp.responses.length)}/${
              yrp.responses.length
            } 个操作`,
          );
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
      }
      if (!complete) throw new Error("录像演算未正常结束");
      assertScriptsReady();
      records.push({ type: 231, payload: new Uint8Array(original) });
      return encodeLocalReplay(records);
    } finally {
      duel.endDuel();
    }
  } finally {
    baseCardReader.finalize?.();
    wrapper.finalize();
  }
}
