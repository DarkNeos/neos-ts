import { SearchOutlined } from "@ant-design/icons";
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { proxy, useSnapshot } from "valtio";

import {
  CardMeta,
  fetchCard,
  searchCards,
  sendSelectOptionResponse,
} from "@/api";
import { quoteCardName } from "@/api/cardText";
import { isDeclarable, isToken } from "@/common";
import { getUIContainer } from "@/container/compat";
import { emptySearchConditions } from "@/middleware/sqlite/fts";
import type { Offer } from "@/service/duel/agent/bridge";
import type { Choice } from "@/service/duel/agent/session";
import { DuelChoice } from "@/stores/duelChoice";
import { Button, Checkbox, Input, Pagination } from "@/ui/controls";
import { ScrollableArea, YgoCard } from "@/ui/Shared";

import { NeosModal } from "../NeosModal";
import styles from "./index.module.scss";

const MAX_DESC_LEN = 20;
const PAGE_SIZE = 30;

interface Props {
  isOpen: boolean;
  opcodes: number[];
  requestId: number;
}

const defaultProps = {
  isOpen: false,
  opcodes: [],
  requestId: 0,
};

const store = proxy<Props>({ ...defaultProps });

export const AnnounceModal: React.FC = () => {
  const { isOpen, requestId } = useSnapshot(store);
  const [searchWord, setSearchWord] = useState("");
  const [namesOnly, setNamesOnly] = useState(false);
  const { t } = useTranslation("BuildDeck");
  const [cardList, setCardList] = useState<CardMeta[]>([]);
  const [selected, setSelected] = useState<CardMeta | undefined>(undefined);
  const [page, setPage] = useState(1);
  const composing = useRef(false);
  const pageStart = (page - 1) * PAGE_SIZE;
  const visibleCards = cardList.slice(pageStart, pageStart + PAGE_SIZE);
  const selectionOnPage = visibleCards.some((card) => card.id === selected?.id);

  const handleSearch = () => {
    const result = searchCards({
      query: searchWord,
      conditions: emptySearchConditions,
      namesOnly,
    }).filter(
      (card) =>
        isDeclarable(card, store.opcodes) && !isToken(card.data.type ?? 0),
    );

    // 清掉之前选中的记录
    setSelected(undefined);
    setPage(1);
    setCardList(result);
  };
  const onSummit = () => {
    if (selected !== undefined) {
      // 宣言响应使用卡号，搜索结果中的列表位置不参与协议响应。
      // eslint-disable-next-line valtio/state-snapshot-rule -- 旧事件必须携带原请求编号。
      choice.submit(selected.id, requestId);
    }
  };
  useEffect(() => {
    setSearchWord("");
    setCardList([]);
    setSelected(undefined);
    setPage(1);
    composing.current = false;
  }, [requestId]);
  useEffect(() => {
    // 搜索范围改变时重查当前宣言列表，并清除不再可靠的旧选择。
    if (store.isOpen) handleSearch();
  }, [namesOnly]);

  return (
    <NeosModal
      movable
      title="请输入关键字并选择宣言的卡"
      open={isOpen}
      footer={
        <Button
          type="primary"
          data-testid="duel-announce-submit"
          disabled={selected === undefined}
          onClick={onSummit}
        >
          确定
        </Button>
      }
    >
      <div className={styles.container} data-testid="duel-announce-modal">
        <Input
          className={styles.input}
          data-testid="duel-announce-search"
          aria-label="宣言卡片搜索"
          placeholder="请输入宣言卡名(或关键字)"
          variant="borderless"
          value={searchWord}
          onChange={(e) => setSearchWord(e.target.value)}
          suffix={
            <Button
              data-testid="duel-announce-search-submit"
              aria-label="搜索宣言卡片"
              type="text"
              icon={<SearchOutlined />}
              onClick={() => handleSearch()}
            />
          }
          onCompositionStart={() => (composing.current = true)}
          onCompositionEnd={() => (composing.current = false)}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !composing.current &&
              !event.nativeEvent.isComposing &&
              event.nativeEvent.keyCode !== 229
            ) {
              event.preventDefault();
              handleSearch();
            }
          }}
          allowClear
        />
        <Checkbox
          data-testid="duel-announce-name-only"
          checked={namesOnly}
          onChange={(event) => setNamesOnly(event.target.checked)}
        >
          {t("SearchNameOnly")}
        </Checkbox>
        <div className={styles.summary} role="status" aria-live="polite">
          <span data-testid="duel-announce-results-count">
            共 {cardList.length} 张
            {cardList.length > 0 &&
              `，当前显示 ${pageStart + 1}–${pageStart + visibleCards.length}`}
          </span>
          <span data-testid="duel-announce-selected">
            {selected
              ? `已选：${selected.text.name || selected.id}${
                  selectionOnPage ? "" : "（不在当前页）"
                }`
              : "尚未选择卡片"}
          </span>
        </div>
        <ScrollableArea key={page} maxHeight="50vh">
          <ul className="neos-list">
            {visibleCards.map((item) => (
              <li
                key={item.id}
                className={styles.row}
                data-testid="duel-announce-card-option"
                data-card-code={item.id}
              >
                <Checkbox
                  className={styles.option}
                  aria-label={item.text.name || `卡片 ${item.id}`}
                  checked={item.id === selected?.id}
                  onChange={(event) =>
                    setSelected(event.target.checked ? item : undefined)
                  }
                >
                  <YgoCard
                    className={styles.card}
                    code={item.id}
                    loading="lazy"
                  />
                  <span className={styles.description}>
                    <strong>{quoteCardName(item.text.name)}</strong>
                    <span>
                      {(item.text.desc ?? "").substring(0, MAX_DESC_LEN)}
                      {(item.text.desc?.length ?? 0) > MAX_DESC_LEN && "…"}
                    </span>
                  </span>
                </Checkbox>
              </li>
            ))}
          </ul>
        </ScrollableArea>
        {cardList.length > PAGE_SIZE && (
          <Pagination
            className={styles.pagination}
            current={page}
            total={cardList.length}
            pageSize={PAGE_SIZE}
            onChange={setPage}
          />
        )}
      </div>
    </NeosModal>
  );
};

const choice = new DuelChoice<number>(() => {
  store.isOpen = false;
  store.opcodes = [];
});

export const displayAnnounceModal = async (
  opcodes: number[],
  offer?: Offer,
) => {
  const conn = getUIContainer().conn;
  const request = choice.open({
    kind: "announce",
    eligible: () => getUIContainer().conn === conn,
    validate: (code) => Number.isInteger(code) && code > 0,
    respond: (code) => sendSelectOptionResponse(conn, code),
  });
  if (!request) return;
  store.opcodes = opcodes;
  store.requestId = request.id;
  store.isOpen = true;
  if (offer) {
    const search = (query: string | number, page: number): Choice[] => {
      const text = String(query).trim();
      const numeric = /^\d+$/.test(text);
      const code = Number(text);
      if (
        (typeof query === "number" && !numeric) ||
        (numeric && (!Number.isSafeInteger(code) || code <= 0))
      )
        return [];
      const cards = numeric
        ? [fetchCard(code)]
        : searchCards({ query: text, conditions: emptySearchConditions });
      return cards
        .filter(
          (card) =>
            card.id &&
            (!numeric || card.id === code) &&
            card.data.type &&
            !isToken(card.data.type) &&
            isDeclarable(card, opcodes),
        )
        .slice(page * 24, page * 24 + 24)
        .map(({ id, text }) => ({
          description: "DECLARE " + id + " " + text.name,
          submit: (initiator) => request.submit(id, initiator),
        }));
    };
    let first: ReturnType<typeof search> | undefined;
    offer({
      ...request,
      kind: "announce",
      question: () =>
        "Declare one legal card. Use declarations(requestId, query, page) to filter.",
      search,
      choices: () => (first ??= search("", 0)),
    });
  }
  await request.result;
};
