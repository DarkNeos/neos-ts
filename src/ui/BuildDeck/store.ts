import { shuffle } from "lodash-es";
import { type INTERNAL_Snapshot as Snapshot, proxy } from "valtio";

import { type CardMeta, fetchCard } from "@/api";
import { deckPoolIssue, inDeckPool } from "@/api/deckPool";
import { isExtraDeckCard, isToken } from "@/common";
import { banlistStore } from "@/stores/banlistStore";
import type { IDeck } from "@/stores/deckStore";
import i18next from "@/ui/I18N/resources";
import { Type } from "@/ui/Shared/DeckZone";

import { compareCards, type EditingDeck } from "./utils";

// The edit flag records an interaction. A cloud draft can also be restored by hand.
export function hasDeckEdits(
  editor: Snapshot<typeof editDeckStore>,
  cloud?: Snapshot<IDeck>,
) {
  if (!cloud || !editor.edited) return editor.edited;
  return (
    editor.deckName !== cloud.deckName ||
    (["main", "extra", "side"] as const).some(
      (zone) =>
        editor[zone].length !== cloud[zone].length ||
        editor[zone].some((card, index) => card.id !== cloud[zone][index]),
    )
  );
}

export const editDeckStore = proxy({
  deckName: "",
  main: [] as CardMeta[],
  extra: [] as CardMeta[],
  side: [] as CardMeta[],

  // 标脏
  edited: false,

  // 方法
  /** 新卡追加到末尾，保留用户为不洗牌训练安排的现有顺序。 */
  add(type: Type, card: CardMeta) {
    // 切回其他环境时，草稿仍需保留通用库的卡片数据。
    const current =
      banlistStore.environment === "1103" ? fetchCard(card.id) : card;
    editDeckStore[type].push(current);
    editDeckStore.edited = true;
  },
  /** 优先按位置删除指定副本，兼容没有索引的搜索和旧调用入口。 */
  remove(type: Type, card: CardMeta, index?: number) {
    const removeIndex =
      index ?? editDeckStore[type].findIndex((item) => item.id === card.id);
    if (editDeckStore[type][removeIndex]?.id === card.id) {
      editDeckStore[type].splice(removeIndex, 1);
      editDeckStore.edited = true;
    }
  },
  /** before 是删除源卡前的插入位置；向后移动时需扣除源卡占用的位置。 */
  reorder(type: Type, from: number, before: number) {
    const cards = editDeckStore[type];
    if (from < 0 || from >= cards.length || before < 0 || before > cards.length)
      return;
    const destination = before > from ? before - 1 : before;
    if (from === destination) return;
    const [card] = cards.splice(from, 1);
    cards.splice(destination, 0, card);
    editDeckStore.edited = true;
  },
  set(deck: EditingDeck) {
    editDeckStore.deckName = deck.deckName;
    editDeckStore.main = deck.main;
    editDeckStore.extra = deck.extra;
    editDeckStore.side = deck.side;
    editDeckStore.edited = false;
  },
  clear() {
    editDeckStore.main = [];
    editDeckStore.extra = [];
    editDeckStore.side = [];
    editDeckStore.edited = true;
  },
  /**
   * 打乱
   * @description 通常只有主卡组有打乱的需求，但这里也支持额外和副卡组
   */
  shuffle(deck: EditingDeck, type: Type = "main") {
    editDeckStore[type] = shuffle(deck[type]);
    editDeckStore.edited = true;
  },
  sort(deck: EditingDeck, type: Type = "main") {
    const pool =
      banlistStore.environment === "1103"
        ? banlistStore.pool1103?.cards
        : undefined;
    editDeckStore[type] = deck[type].sort((a, b) =>
      compareCards(pool?.get(a.id) ?? a, pool?.get(b.id) ?? b),
    );
    editDeckStore.edited = true;
  },
  getAll() {
    return [
      ...editDeckStore.main,
      ...editDeckStore.extra,
      ...editDeckStore.side,
    ];
  },
  /** 一张卡能不能放入某个区 */
  canAdd(
    card: CardMeta,
    type: Type,
    source: Type | "search",
  ): { result: boolean; reason: string } {
    const historical = banlistStore.environment === "1103";
    const pool = historical ? banlistStore.pool1103?.cards : undefined;
    if (source === "search") {
      const issue = deckPoolIssue(banlistStore);
      if (issue) return { result: false, reason: i18next.t(issue) };
      if (!inDeckPool(card, banlistStore))
        return {
          result: false,
          reason: i18next.t("BuildDeck:OutsidePool", {
            environment: banlistStore.environment.toUpperCase(),
          }),
        };
    }
    const deckType = editDeckStore[type];
    const cardType = card.data.type ?? 0;

    let result = true,
      reason = "";

    if (isToken(cardType)) {
      result = false;
      reason = i18next.t("BuildDeck:NoTokens");
    }

    const countLimit = type === "main" ? 60 : 15;
    if (deckType.length >= countLimit) {
      result = false;
      reason = i18next.t("BuildDeck:SizeLimit", { count: countLimit });
    }

    if (
      (type === "extra" && !isExtraDeckCard(cardType)) ||
      (type === "main" && isExtraDeckCard(cardType))
    ) {
      result = false;
      reason = i18next.t("BuildDeck:WrongType");
    }
    const max = 3; // 这里无需参考禁卡表
    const numOfSameCards =
      editDeckStore.getAll().filter((copy) => {
        const c = pool?.get(copy.id) ?? copy;
        return (
          c.id === card.id ||
          c.data.alias === card.id ||
          c.id === card.data.alias ||
          (historical && !!card.data.alias && c.data.alias === card.data.alias)
        );
      }).length - (source !== "search" ? 1 : 0);

    if (numOfSameCards >= max) {
      result = false;
      reason = i18next.t("BuildDeck:CopyLimit", { count: max });
    }

    return { result, reason };
  },
}) satisfies EditingDeck;
