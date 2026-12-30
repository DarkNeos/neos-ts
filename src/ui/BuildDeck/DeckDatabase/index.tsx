import {
  AppstoreOutlined,
  ArrowLeftOutlined,
  CloudOutlined,
  DeleteOutlined,
  FilterOutlined,
  SearchOutlined,
  SortAscendingOutlined,
} from "@ant-design/icons";
import { isEqual } from "lodash-es";
import { OverlayScrollbarsComponentRef } from "overlayscrollbars-react";
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useDrop } from "react-dnd";
import { useTranslation } from "react-i18next";
import { ref as storeRef, useSnapshot } from "valtio";

import { CardMeta, searchCards } from "@/api";
import { deckPoolIssue, inDeckPool } from "@/api/deckPool";
import { parse408Pool } from "@/api/pool408";
import { isToken } from "@/common";
import { envConfig } from "@/config/env";
import { fetchCardResource } from "@/infra/cardResource";
import {
  emptySearchConditions,
  FtsConditions,
  type FtsParams,
} from "@/middleware/sqlite/fts";
import { banlistStore } from "@/stores/banlistStore";
import { mdproDeckStore } from "@/stores/mdproDeckStore";
import {
  Button,
  Checkbox,
  Dropdown,
  Input,
  type InputRef,
  type MenuProps,
} from "@/ui/controls";
import { DeckCardDragItem, Loading, ScrollableArea, Select } from "@/ui/Shared";
import { useRequireLogin } from "@/ui/Shared/useRequireLogin";

import { Filter } from "../Filter";
import styles from "../index.module.scss";
import { editDeckStore } from "../store";
import { focusAtCurrentZoom } from "../utils";
import { CardResults } from "./CardResults";
import { DeckResults } from "./DeckResults";
import { RelatedResults } from "./RelatedResults";

export interface RelatedRequest {
  id: number;
  name?: string;
}

/** 卡片库，选择卡片加入正在编辑的卡组 */
export const DeckDatabase: React.FC<{
  showMdproDecks: boolean;
  setShowMdproDecks: (show: boolean) => void;
  guideAdd: boolean;
  related?: RelatedRequest;
  onReturn: () => void;
}> = ({ showMdproDecks, setShowMdproDecks, guideAdd, related, onReturn }) => {
  const requireLogin = useRequireLogin();
  const [filterOpen, setFilterOpen] = useState(false);
  const filterButton = useRef<HTMLButtonElement>(null);
  const closeFilter = () => {
    setFilterOpen(false);
    filterButton.current?.focus({ preventScroll: true });
  };
  const keywordInput = useRef<InputRef>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    let height = viewport.height;
    let scale = viewport.scale;
    const revealAboveKeyboard = () => {
      const input = keywordInput.current?.input;
      if (
        input &&
        input === document.activeElement &&
        scale > 1 &&
        viewport.scale === scale &&
        viewport.height < height
      ) {
        const rect = input.getBoundingClientRect();
        if (
          rect.bottom > viewport.offsetTop + viewport.height ||
          rect.top < viewport.offsetTop
        ) {
          input.scrollIntoView({ block: "nearest", inline: "nearest" });
        }
      }
      height = viewport.height;
      scale = viewport.scale;
    };
    viewport.addEventListener("resize", revealAboveKeyboard);
    return () => viewport.removeEventListener("resize", revealAboveKeyboard);
  }, []);
  const [cardQuery, setCardQuery] = useState("");
  const [deckQuery, setDeckQuery] = useState(() => mdproDeckStore.state.query);
  const [namesOnly, setNamesOnly] = useState(false);
  const [searchConditions, setSearchConditions] = useState<FtsConditions>(
    emptySearchConditions,
  );
  const [catalog, setCatalog] = useState<CardMeta[]>([]);
  const [searchCardResult, setSearchCardResult] = useState<CardMeta[]>([]);

  const defaultSort = (a: CardMeta, b: CardMeta) => a.id - b.id;
  const sortRef = useRef<(a: CardMeta, b: CardMeta) => number>(defaultSort);
  const [sortEdited, setSortEdited] = useState(false);

  const { onlyMine, total } = useSnapshot(mdproDeckStore.state);
  const searchWord = showMdproDecks ? deckQuery : cardQuery;
  const setSearchWord = showMdproDecks ? setDeckQuery : setCardQuery;

  const setSortRef = (sort: (a: CardMeta, b: CardMeta) => number) => {
    sortRef.current = sort;
    setSearchCardResult([...searchCardResult].sort(sort));
    setSortEdited(true);
  };

  const genSort = (
    key: "atk" | "def" | "level" | "lscale",
    scale: 1 | -1 = 1,
  ) => {
    return () =>
      setSortRef(
        (a: CardMeta, b: CardMeta) =>
          ((a.data?.[key] ?? 0) - (b.data?.[key] ?? 0)) * scale,
      );
  };
  const { t } = useTranslation("BuildDeck");
  const dropdownOptions: MenuProps["items"] = (
    [
      [`${t("FromNewToOld")}`, () => setSortRef((a, b) => b.id - a.id)],
      [`${t("FromOldToNew")}`, () => setSortRef((a, b) => a.id - b.id)],
      [`${t("AttackPowerFromHighToLow")}`, genSort("atk", -1)],
      [`${t("AttackPowerFromLowToHigh")}`, genSort("atk")],
      [`${t("DefensePowerFromHighToLow")}`, genSort("def", -1)],
      [`${t("DefensePowerFromLowToHigh")}`, genSort("def")],
      [`${t("StarsRanksLevelsLinkFromHighToLow")}`, genSort("level", -1)],
      [`${t("StarsRanksLevelsLinkFromLowToHigh")}`, genSort("level")],
      [`${t("PendulumScaleFromHighToLow")}`, genSort("lscale", -1)],
      [`${t("PendulumScaleFromLowToHigh")}`, genSort("lscale")],
    ] as const
  ).map(([label, onClick], key) => ({ key, label, onClick }));

  const selection = useSnapshot(banlistStore);
  const { environment, pool408, pool1103 } = selection;
  const issue = deckPoolIssue(selection);
  const [attempt, setAttempt] = useState(0);
  useLayoutEffect(() => {
    if (environment !== "408") return;
    const controller = new AbortController();
    const { signal } = controller;
    banlistStore.pool408 = undefined;
    fetchCardResource(envConfig.env408Resource.pool, {
      init: { cache: "no-store", signal },
    })
      .then((response) => response.text())
      .then((html) => {
        if (!signal.aborted)
          banlistStore.pool408 = storeRef(parse408Pool(html));
      })
      .catch(() => {
        if (!signal.aborted) banlistStore.pool408 = null;
      });
    return () => {
      controller.abort();
      banlistStore.pool408 = undefined;
    };
  }, [environment, attempt]);

  const readPool = (params: FtsParams) => {
    if (deckPoolIssue(banlistStore)) return [];
    const env = banlistStore.environment;
    const pool = banlistStore.pool1103;
    const cards =
      env === "1103" ? pool?.search(params) ?? [] : searchCards(params);
    return cards.filter(
      (card) => !isToken(card.data.type ?? 0) && inDeckPool(card, banlistStore),
    );
  };

  const searchPool = (
    conditions: FtsConditions,
    all = catalog,
    only = namesOnly,
  ) => {
    const cards =
      !cardQuery && isEqual(conditions, emptySearchConditions)
        ? [...all]
        : readPool({ query: cardQuery, conditions, namesOnly: only });
    setSearchCardResult(cards.sort(sortRef.current));
  };

  const handleSearch = (conditions: FtsConditions = searchConditions) => {
    if (showMdproDecks) void mdproDeckStore.search(searchWord);
    else searchPool(conditions);
  };

  // Share the initial blank search with related cards. Refresh both views
  // when the pool changes, including while browsing Deck Plaza.
  useLayoutEffect(() => {
    const all = readPool({ query: "", conditions: emptySearchConditions });
    setCatalog(all);
    searchPool(searchConditions, all);
  }, [environment, pool1103, pool408]);

  const [_, dropRef] = useDrop({
    accept: ["Card"], // 指明该区域允许接收的拖放物。可以是单个，也可以是数组
    // 里面的值就是useDrag所定义的type
    // 当拖拽物在这个拖放区域放下时触发,这个item就是拖拽物的item（拖拽物携带的数据）
    drop: ({ value, source, index }: DeckCardDragItem) => {
      // 拖回搜索区表示删除，索引用于区分卡组中的多个同名副本。
      if (source !== "search") {
        editDeckStore.remove(source, value, index);
      }
    },
  });

  /** 滚动条的ref，用来在翻页之后快速回顶 */
  const ref = useRef<OverlayScrollbarsComponentRef<"div">>(null);
  const scrollToTop = useCallback(() => {
    const viewport = ref.current?.osInstance()?.elements().viewport;
    if (viewport) viewport.scrollTop = 0;
  }, []);
  const { t: i18n } = useTranslation("BuildDeck");
  // Each explicit request should reveal the results, even for the same ID.
  const source = showMdproDecks ? undefined : related;
  const sourceName = useMemo(() => {
    if (source)
      return (
        catalog.find((card) => card.id === source.id)?.text.name ?? source.name
      );
  }, [source, catalog]);
  const relatedHeader = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    scrollToTop();
    if (source) relatedHeader.current?.scrollIntoView({ block: "start" });
  }, [source, scrollToTop]);
  return (
    <div className={styles.container} ref={dropRef}>
      {filterOpen && (
        <Filter
          conditions={searchConditions}
          onConfirm={(next) => {
            setSearchConditions(next);
            closeFilter();
            handleSearch(next);
          }}
          onCancel={closeFilter}
        />
      )}
      <div
        className={styles.sourceTabs}
        role="group"
        aria-label={i18n("Source")}
      >
        <button
          type="button"
          data-tour="cards"
          aria-pressed={!showMdproDecks}
          onClick={() => setShowMdproDecks(false)}
        >
          <AppstoreOutlined aria-hidden />
          {i18n("CardDatabase")}
        </button>
        <button
          type="button"
          data-tour="decks"
          aria-pressed={showMdproDecks}
          onClick={() => setShowMdproDecks(true)}
        >
          <CloudOutlined aria-hidden />
          {i18n("MDProOnlineDeck")}
        </button>
      </div>
      {source && (
        <div
          className={styles.relatedHeader}
          ref={relatedHeader}
          data-testid="related-source"
        >
          <div>
            <span>{t("RelatedCards")}</span>
            <strong>{sourceName}</strong>
          </div>
          <Button icon={<ArrowLeftOutlined />} onClick={onReturn}>
            {t("ReturnToSearch")}
          </Button>
        </div>
      )}
      <div
        hidden={!!source}
        data-tour="query"
        className={`${styles.title} ${styles["database-title"]}`}
      >
        <Input
          ref={keywordInput}
          data-testid="deck-search-input"
          placeholder={i18n("KeywordsPlaceholder")}
          onMouseDown={focusAtCurrentZoom}
          variant="borderless"
          suffix={
            <Button
              data-testid="deck-search-submit"
              type="text"
              icon={<SearchOutlined />}
              aria-label={i18n("Search")}
              onClick={() => handleSearch()}
            />
          }
          value={searchWord}
          onChange={(e) => setSearchWord(e.target.value)}
          onKeyUp={(e) => e.key === "Enter" && handleSearch()}
          allowClear
        />
      </div>
      <div hidden={!!source} className={styles["select-btns"]}>
        {!showMdproDecks && (
          <Checkbox
            className={styles["search-name-only"]}
            data-testid="deck-search-name-only"
            checked={namesOnly}
            onChange={(event) => {
              setNamesOnly(event.target.checked);
              searchPool(searchConditions, catalog, event.target.checked);
            }}
          >
            {t("SearchNameOnly")}
          </Checkbox>
        )}
        {showMdproDecks ? (
          <Select
            title=""
            data-testid="mdpro-deck-scope"
            data-tour={onlyMine ? "mine" : undefined}
            style={{ width: "100%" }}
            value={onlyMine ? "mine" : "all"}
            options={[
              { value: "mine", label: i18n("OnlyShowDecksIUploaded") },
              { value: "all", label: i18n("ShowAllOnlineDecks") },
            ]}
            onChange={(value) => {
              if (value === "mine" && !requireLogin("EditorCloud")) return;
              void mdproDeckStore.search(searchWord, value === "mine");
            }}
          />
        ) : (
          <Button
            type={
              isEqual(emptySearchConditions, searchConditions)
                ? "text"
                : "primary"
            }
            data-tour="filter"
            ref={filterButton}
            icon={<FilterOutlined />}
            onClick={() => setFilterOpen(true)}
          >
            {i18n("Filter")}
          </Button>
        )}
        {showMdproDecks ? (
          <span className={styles.resultCount}>
            {i18n("ResultCount", { count: total })}
          </span>
        ) : (
          <>
            <Dropdown
              menu={{ items: dropdownOptions }}
              trigger={["click"]}
              placement="bottom"
              arrow
            >
              <Button
                type={sortEdited ? "primary" : "text"}
                icon={<SortAscendingOutlined />}
              >
                <span>
                  {i18n("SortBy")}
                  <span className={styles["search-count"]}>
                    ({searchCardResult.length})
                  </span>
                </span>
              </Button>
            </Dropdown>
            <Button
              type="text"
              icon={<DeleteOutlined />}
              onClick={() => {
                setSearchConditions(emptySearchConditions);
                setSortRef(defaultSort);
                setSortEdited(false);
                handleSearch(emptySearchConditions);
              }}
            >
              {i18n("Reset")}
            </Button>
          </>
        )}
      </div>
      <ScrollableArea className={styles["search-cards-container"]} ref={ref}>
        {showMdproDecks ? (
          <DeckResults />
        ) : issue === "BuildDeck:Load408Failed" ? (
          <div role="alert" className={styles.poolError}>
            {t(issue)}
            <Button onClick={() => setAttempt((value) => value + 1)}>
              {t("RetryPool")}
            </Button>
          </div>
        ) : issue ? (
          <Loading />
        ) : source ? (
          <RelatedResults
            catalog={catalog}
            source={source.id}
            scrollToTop={scrollToTop}
          />
        ) : (
          <CardResults
            guideAdd={guideAdd}
            results={searchCardResult}
            scrollToTop={scrollToTop}
          />
        )}
      </ScrollableArea>
    </div>
  );
};
