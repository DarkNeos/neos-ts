import { ygopro } from "@/api";
import { Container } from "@/container";

import { fetchCheckCardMeta } from "../utils";
import { offerFor } from "./agent/bridge";
import { selectCards } from "./cardSelection";
type MsgSelectUnselectCard = ygopro.StocGameMessage.MsgSelectUnselectCard;

// 逐张选择每次只提交点击的候选序号；selected_cards 是服务器累计已选。
// 两组都作为候选，点击累计已选的卡片由服务器执行取消，无需重发整个集合。
export default async (
  container: Container,
  selectUnselectCards: MsgSelectUnselectCard,
) => {
  const offer = offerFor(container, selectUnselectCards.player);
  const context = container.context;
  const {
    finishable,
    cancelable,
    min,
    max,
    selectable_cards: selectableCards,
    selected_cards: selectedCards,
  } = selectUnselectCards;
  const candidates = await fetchCheckCardMeta(context, selectableCards);
  const chosen = await fetchCheckCardMeta(context, selectedCards, true);
  await selectCards(
    container,
    {
      selectionKind: "count",
      totalLevels: 0,
      overflow: false,
      single: true,
      min,
      max,
      finishable,
      cancelable,
      mustSelects: [],
      selectables: [...candidates.selectables, ...chosen.selecteds],
    },
    offer,
  );
};
