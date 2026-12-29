import React, { memo, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { subscribe } from "valtio";

import { CardMeta } from "@/api";
import type { Relation } from "@/api/relatedCards";
import { Pagination } from "@/ui/controls";
import { DeckCard, DeckCardMouseUpEvent, IconFont } from "@/ui/Shared";

import { showSelectedCard } from "../..";
import { editDeckStore } from "../../store";
import { useAddCard } from "../../useAddCard";
import { primaryZone } from "../../utils";
import styles from "./index.module.scss";

/** 搜索区的搜索结果，使用memo避免重复渲染 */
export const CardResults: React.FC<{
  guideAdd: boolean;
  results: CardMeta[];
  reasons?: ReadonlyMap<number, Relation>;
  scrollToTop: () => void;
}> = memo(({ guideAdd, results, reasons, scrollToTop }) => {
  const { t } = useTranslation("CardDetails");
  const add = useAddCard();
  const totals = useMemo(() => {
    const counts = new Map<Relation, number>();
    for (const reason of reasons?.values() ?? [])
      counts.set(reason, (counts.get(reason) ?? 0) + 1);
    return counts;
  }, [reasons]);
  const itemsPerPage = 196; // 每页显示的数据数量
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    setCurrentPage(1);
  }, [results]);

  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentData = results.slice(startIndex, endIndex);

  const [example, setExample] = useState<number>();
  useEffect(() => {
    if (!guideAdd) return;
    const page = results.slice(startIndex, endIndex);
    const update = () => {
      const eligible = (card: CardMeta) =>
        editDeckStore.canAdd(card, primaryZone(card), "search").result;
      const card =
        page.find((item) => primaryZone(item) === "main" && eligible(item)) ??
        page.find(eligible);
      setExample(card?.id);
    };
    update();
    return subscribe(editDeckStore, update);
  }, [guideAdd, results, startIndex, endIndex]);

  /** 中键和右键的加卡快捷操作通过 mouseup 处理，以兼容 Safari。 */
  const handleMouseUp = (payload: DeckCardMouseUpEvent) => {
    const { event, card } = payload;
    switch (event.button) {
      // 中键
      case 1:
        add(card, "side");
        break;
      // 右键
      case 2:
        add(card, primaryZone(card));
        break;
      default:
        break;
    }
  };

  return (
    <>
      {results.length ? (
        <>
          <p className={styles.touchHint}>{t("BuildDeck:TouchCardHint")}</p>
          <div
            data-tour-card={guideAdd ? example : undefined}
            className={styles["search-cards"]}
            // The drag backend cancels native pans on the first touchmove.
            // Events from a deck drag keep their original target outside this grid.
            onTouchMoveCapture={(event) => event.stopPropagation()}
          >
            {currentData.map((card, index) => {
              const reason = reasons?.get(card.id);
              const first =
                !index || reason !== reasons?.get(currentData[index - 1].id);
              return (
                <React.Fragment key={card.id}>
                  {reason && first && (
                    <h3 className={styles.group} data-relation={reason}>
                      {t(`BuildDeck:${reason}`)} · {totals.get(reason)}
                    </h3>
                  )}
                  <DeckCard
                    value={card}
                    source="search"
                    onClick={showSelectedCard}
                    onMouseUp={handleMouseUp}
                  />
                </React.Fragment>
              );
            })}
          </div>
          {results.length > itemsPerPage && (
            <div style={{ textAlign: "center", padding: "0.625rem 0 1.25rem" }}>
              <Pagination
                className={styles.pages}
                current={currentPage}
                onChange={(page) => {
                  setCurrentPage(page);
                  scrollToTop();
                }}
                total={results.length}
                pageSize={itemsPerPage}
              />
            </div>
          )}
        </>
      ) : (
        <div className={styles.empty}>
          <IconFont type="icon-empty" size={40} />
          <div>{t("NoCardsFound")}</div>
        </div>
      )}
    </>
  );
});
