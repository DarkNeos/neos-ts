import { SearchOutlined } from "@ant-design/icons";
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSnapshot } from "valtio";

import type { CardMeta } from "@/api";
import { quoteCardName } from "@/api/cardText";
import { declarationState } from "@/service/duel/decisions";
import { Button, Checkbox, Input, Pagination } from "@/ui/controls";
import { ScrollableArea, YgoCard } from "@/ui/Shared";

import { NeosModal } from "../NeosModal";
import styles from "./index.module.scss";

const MAX_DESC_LEN = 20;
const PAGE_SIZE = 30;

export const AnnounceModal: React.FC = () => {
  const { request } = useSnapshot(declarationState);
  const selected = request?.state.selected;
  const search = request?.search;
  const select = request?.select;
  const id = request?.id;
  const [searchWord, setSearchWord] = useState("");
  const [namesOnly, setNamesOnly] = useState(false);
  const { t } = useTranslation("BuildDeck");
  const [cardList, setCardList] = useState<CardMeta[]>([]);
  const [page, setPage] = useState(1);
  const composing = useRef(false);
  const pageStart = (page - 1) * PAGE_SIZE;
  const visibleCards = cardList.slice(pageStart, pageStart + PAGE_SIZE);
  const selectionOnPage = visibleCards.some((card) => card.id === selected?.id);

  const handleSearch = () => {
    if (!search) return;
    const result = search(searchWord, namesOnly);
    select?.();
    setPage(1);
    setCardList(result);
  };
  useEffect(() => {
    setSearchWord("");
    setCardList([]);
    setPage(1);
    composing.current = false;
  }, [id]);
  useEffect(() => {
    // 搜索范围改变时重查当前宣言列表，并清除不再可靠的旧选择。
    handleSearch();
  }, [namesOnly]);

  return (
    <NeosModal
      movable
      title="请输入关键字并选择宣言的卡"
      open={!!request}
      footer={
        <Button
          type="primary"
          data-testid="duel-announce-submit"
          disabled={selected === undefined}
          onClick={() => request?.confirm()}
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
                    select?.(event.target.checked ? item : undefined)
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

export { displayAnnounceModal } from "@/service/duel/decisions";
