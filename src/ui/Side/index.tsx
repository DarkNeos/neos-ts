import { CheckOutlined, UndoOutlined } from "@ant-design/icons";
import classNames from "classnames";
import { HTML5toTouch } from "rdndmb-html5-to-touch";
import React, { useEffect, useState, useSyncExternalStore } from "react";
import { DndProvider } from "react-dnd-multi-backend";
import { useTranslation } from "react-i18next";
import { LoaderFunction, useNavigate } from "react-router-dom";
import { useSnapshot } from "valtio";

import { CardMeta, fetchCard, sendUpdateDeck } from "@/api";
import { isExtraDeckCard } from "@/common";
import { getUIContainer } from "@/container/compat";
import { AudioActionType, changeScene } from "@/infra/audio";
import { IDeck, roomStore, SideStage, sideStore } from "@/stores";
import { Button, Space, useFeedback } from "@/ui/controls";

import { CardDetail } from "../BuildDeck/CardDetail";
import { portraitDeckQuery } from "../BuildDeck/utils";
import {
  DeckCardMouseUpEvent,
  DeckZone,
  ScrollableArea,
  Type,
} from "../Shared";
import { Chat } from "../WaitRoom/Chat";
import styles from "./index.module.scss";
import { moveSideCard } from "./moveSideCard";
import { TpModal } from "./TpModal";

const phone = window.matchMedia(
  `${portraitDeckQuery} and (any-pointer: coarse)`,
);
const subscribe = (listener: () => void) => {
  phone.addEventListener("change", listener);
  return () => phone.removeEventListener("change", listener);
};
const zones = ["main", "extra", "side"] as const;
const headings = { main: "MainZone", extra: "ExtraZone", side: "SideZone" };

interface Selection {
  source: Type;
  card: CardMeta;
  index: number;
}

function destinationFor(source: Type, card: CardMeta): Type {
  if (source !== "side") return "side";
  return isExtraDeckCard(card.data.type ?? 0) ? "extra" : "main";
}

export const loader: LoaderFunction = async () => {
  // 更新场景
  changeScene(AudioActionType.BGM_DECK);
  return null;
};

export const Component: React.FC = () => {
  const { t } = useTranslation("BuildDeck");
  const container = getUIContainer();
  const { message } = useFeedback();
  const initialDeck = sideStore.getSideDeck();
  const { stage } = useSnapshot(sideStore);
  const { errorMsg, lflist } = useSnapshot(roomStore);
  const [deck, setDeck] = useState<IDeck>(initialDeck);
  const touch = useSyncExternalStore(subscribe, () => phone.matches);
  const [detailCode, setDetailCode] = useState(0);
  const [selected, setSelected] = useState<Selection>();
  const navigate = useNavigate();
  const canAdd = (card: CardMeta, type: Type, _source: Type | "search") => {
    const cardType = card.data.type ?? 0;
    if (
      (type === "extra" && !isExtraDeckCard(cardType)) ||
      (type === "main" && isExtraDeckCard(cardType))
    ) {
      return { result: false, reason: t("WrongType") };
    } else {
      return { result: true, reason: "" };
    }
  };
  const onChange = (
    card: CardMeta,
    source: Type | "search",
    destination: Type,
    sourceIndex?: number,
  ) => {
    if (source === "search" || source === destination) return;
    setDeck((prev) =>
      moveSideCard(prev, source, destination, card.id, sourceIndex),
    );
    setSelected(undefined);
  };
  const onCardMouseUp = (
    source: Type,
    { event, card, index }: DeckCardMouseUpEvent,
  ) => {
    setDetailCode(card.id);
    if (index === undefined) return;
    if (event.button === 2) {
      event.preventDefault();
      onChange(card, source, destinationFor(source, card), index);
    } else {
      setSelected({ source, card, index });
    }
  };
  const onReset = () => {
    setDeck(initialDeck);
    setSelected(undefined);
    message.info(t("ResetSuccessful"));
  };
  const onSubmit = () => {
    sendUpdateDeck(container.conn, deck);
    sideStore.setSideDeck(deck);
  };

  useEffect(() => {
    if (stage === SideStage.SIDE_CHANGED) {
      message.info(t("SideSuccess"));
    }
    if (stage === SideStage.DUEL_START) {
      // 决斗开始，跳转
      navigate("/duel");
    }
  }, [stage]);
  useEffect(() => {
    if (errorMsg !== undefined && errorMsg !== "") {
      message.error(errorMsg);
      roomStore.errorMsg = undefined;
    }
  }, [errorMsg]);

  const destination =
    selected && destinationFor(selected.source, selected.card);
  return (
    <DndProvider options={HTML5toTouch}>
      <div className={classNames(styles.container, touch && styles.touch)}>
        <div className={styles.sider}>
          <Chat />
        </div>
        <div className={styles.content}>
          <div className={styles["deck-container"]}>
            <Space className={styles.title}>
              <div>
                <h1>{t("SideZone")}</h1>
                {!touch && <p>{t("SideMouseHint")}</p>}
              </div>
              <Space style={{ marginRight: 6 }}>
                <Button
                  type="text"
                  size="small"
                  icon={<UndoOutlined />}
                  onClick={onReset}
                >
                  {t("Reset")}
                </Button>
                <Button
                  type="primary"
                  size="small"
                  icon={<CheckOutlined />}
                  disabled={stage > SideStage.SIDE_CHANGING}
                  onClick={onSubmit}
                >
                  {t("Menu:Confirm")}
                </Button>
              </Space>
            </Space>
            {touch && (
              <>
                <p className={styles.hint}>{t("SideTouchHint")}</p>
                <div className={styles.counts} role="status">
                  {zones.map((type) => (
                    <span
                      key={type}
                      aria-current={selected?.source === type || undefined}
                    >
                      {t(headings[type])} <b>{deck[type].length}</b>
                    </span>
                  ))}
                </div>
              </>
            )}
            <ScrollableArea className={styles["deck-zone"]}>
              {zones.map((type) => (
                <DeckZone
                  heading={t(headings[type])}
                  canDrag={!touch}
                  selectedIndex={
                    touch && selected?.source === type
                      ? selected.index
                      : undefined
                  }
                  key={type}
                  type={type}
                  cards={[...deck[type]].map((id) => fetchCard(id))}
                  canAdd={canAdd}
                  onChange={onChange}
                  onElementMouseUp={(event) => onCardMouseUp(type, event)}
                  banlistHash={lflist}
                />
              ))}
            </ScrollableArea>
            {touch && selected && destination && (
              <CardDetail
                code={selected.card.id}
                open
                onClose={() => setSelected(undefined)}
                portraitAction={
                  <Button
                    className={styles.move}
                    type="primary"
                    disabled={stage > SideStage.SIDE_CHANGING}
                    onClick={() =>
                      onChange(
                        selected.card,
                        selected.source,
                        destination,
                        selected.index,
                      )
                    }
                  >
                    {t("MoveToZone", { zone: t(headings[destination]) })}
                  </Button>
                }
              />
            )}
          </div>
        </div>
        {!touch && (
          <div className={styles["detail-container"]}>
            <CardDetail code={detailCode} open />
          </div>
        )}
      </div>
      <TpModal />
    </DndProvider>
  );
};
