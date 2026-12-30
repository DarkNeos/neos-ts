import { sendSelectSingleResponse, ygopro } from "@/api";
import { Container } from "@/container";
import i18next from "@/infra/i18n";
import { ChainSetting, fetchSelectHintMeta } from "@/stores";

import { fetchCheckCardMeta } from "../utils";
import { offerFor } from "./agent/bridge";
import { selectCards } from "./cardSelection";
import { decisionsFor } from "./decisions";

type MsgSelectChain = ygopro.StocGameMessage.MsgSelectChain;
export default async (container: Container, selectChain: MsgSelectChain) => {
  const offer = offerFor(container, selectChain.player);
  const conn = container.conn;
  const context = container.context;
  if (conn.cancelled || conn.isClosed()) return;
  const spCount = selectChain.special_count;
  const chains = selectChain.chains;
  const chainSetting =
    chains.length && context.chainOverride
      ? context.chainOverride.setting
      : context.matStore.chainSetting;

  // 计算强制发动的卡片数量
  const forceCount = chains.filter((chain) => chain.forced).length;

  const pass = () => sendSelectSingleResponse(conn, -1);
  if (!chains.length) {
    if (chainSetting !== ChainSetting.CHAIN_ALL && pass()) return;
    if (offer.current() && !conn.isClosed())
      await decisionsFor(offer).displayYesNoModal(
        i18next.t("Hint:NoChain"),
        true,
        0,
        offer,
        pass,
      );
    return;
  }

  if (
    !forceCount &&
    (chainSetting === ChainSetting.CHAIN_IGNORE ||
      (!spCount &&
        chainSetting !== ChainSetting.CHAIN_ALL &&
        chainSetting !== ChainSetting.CHAIN_AVAILABLE)) &&
    pass()
  )
    return;

  fetchSelectHintMeta(context.matStore, { selectHintData: 203 });
  const { selectables } = await fetchCheckCardMeta(context, chains);
  await selectCards(
    container,
    {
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
    },
    offer,
  );
};
