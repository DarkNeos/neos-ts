import { SearchOutlined } from "@ant-design/icons";
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSnapshot } from "valtio";

import type { CardMeta } from "@/api";
import { quoteCardName } from "@/api/cardText";
import { declarationState } from "@/service/duel/decisions";
import { Button, Checkbox, Input, Pagination } from "@/ui/controls";
import i18next from "@/ui/I18N/resources";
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
      title={i18next.t("Duel:Announce")}
      open={!!request}
      footer={
        <Button
          type="primary"
          data-testid="duel-announce-submit"
          disabled={selected === undefined}
          onClick={() => request?.confirm()}
        >
          {i18next.t("Menu:Confirm")}
        </Button>
      }
    >
      <div className={styles.container} data-testid="duel-announce-modal">
        <Input
          className={styles.input}
          data-testid="duel-announce-search"
          aria-label={i18next.t("Duel:AnnounceSearch")}
          placeholder={i18next.t("Duel:AnnounceHint")}
          variant="borderless"
          value={searchWord}
          onChange={(e) => setSearchWord(e.target.value)}
          suffix={
            <Button
              data-testid="duel-announce-search-submit"
              aria-label={i18next.t("Duel:SearchCards")}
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
            {i18next.t("Duel:Found", { count: cardList.length })}
            {cardList.length > 0 &&
              i18next.t("Duel:Showing", {
                first: pageStart + 1,
                last: pageStart + visibleCards.length,
              })}
          </span>
          <span data-testid="duel-announce-selected">
            {selected
              ? `${i18next.t("Duel:Selected", {
                  name: selected.text.name || selected.id,
                })}${selectionOnPage ? "" : i18next.t("Duel:OffPage")}`
              : i18next.t("Duel:NoneSelected")}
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
                  aria-label={
                    item.text.name ||
                    i18next.t("Match:AIPreviewCard", { code: item.id })
                  }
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
