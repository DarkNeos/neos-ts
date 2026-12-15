import { sendSelectSingleResponse, ygopro } from "@/api";
import { Container } from "@/container";
import { ChainSetting, fetchSelectHintMeta } from "@/stores";
import { displayYesNoModal } from "@/ui/Duel/Message/YesNoModal";

import { fetchCheckCardMeta } from "../utils";
import { yieldToPlayer } from "./agent/bridge";
import { selectCards } from "./cardSelection";

type MsgSelectChain = ygopro.StocGameMessage.MsgSelectChain;
export default async (container: Container, selectChain: MsgSelectChain) => {
  const conn = container.conn;
  const context = container.context;
  if (conn.cancelled || conn.isClosed()) return;
  const spCount = selectChain.special_count;
  const chains = selectChain.chains;
  const chainSetting = context.matStore.chainSetting;

  // 计算强制发动的卡片数量
  const forceCount = chains.filter((chain) => chain.forced).length;

  if (chains.length === 0 && chainSetting === ChainSetting.CHAIN_ALL) {
    yieldToPlayer(container);
    const confirmed = await displayYesNoModal("没有卡片可以连锁。", true);
    if (confirmed && !conn.cancelled && !conn.isClosed())
      sendSelectSingleResponse(conn, -1);
    return;
  }

  if (
    !forceCount &&
    (!chains.length ||
      chainSetting === ChainSetting.CHAIN_IGNORE ||
      (!spCount &&
        chainSetting !== ChainSetting.CHAIN_ALL &&
        chainSetting !== ChainSetting.CHAIN_AVAILABLE))
  ) {
    sendSelectSingleResponse(conn, -1);
    return;
  }

  yieldToPlayer(container);
  fetchSelectHintMeta({ selectHintData: 203 });
  const { selectables } = await fetchCheckCardMeta(context, chains);
  await selectCards(container, {
    selectionKind: "count",
    isChain: true,
    cancelable: forceCount === 0,
    min: 1,
    max: 1,
    totalLevels: 0,
    overflow: false,
    single: false,
    mustSelects: [],
    selectables,
  });
};
