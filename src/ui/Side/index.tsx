import { CheckOutlined, UndoOutlined } from "@ant-design/icons";
import { HTML5toTouch } from "rdndmb-html5-to-touch";
import React, { useEffect, useState } from "react";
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
import {
  DeckCardMouseUpEvent,
  DeckZone,
  ScrollableArea,
  Type,
} from "../Shared";
import { Chat } from "../WaitRoom/Chat";
import styles from "./index.module.scss";
import { TpModal } from "./TpModal";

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
  const [selectedCard, setSelectedCard] = useState(0);
  const navigate = useNavigate();
  const canAdd = (card: CardMeta, type: Type, _source: Type | "search") => {
    const cardType = card.data.type ?? 0;
    if (
      (type === "extra" && !isExtraDeckCard(cardType)) ||
      (type === "main" && isExtraDeckCard(cardType))
    ) {
      return { result: false, reason: "卡片种类不符合" };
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
    setDeck((prev) => {
      const removeIndex =
        sourceIndex ?? prev[source].findIndex((id) => id === card.id);
      if (prev[source][removeIndex] !== card.id) return prev;

      return {
        ...prev,
        [source]: prev[source].filter((_, index) => index !== removeIndex),
        [destination]: [...prev[destination], card.id],
      };
    });
  };
  const onCardMouseUp = (
    source: Type,
    { event, card, index }: DeckCardMouseUpEvent,
  ) => {
    setSelectedCard(card.id);
    if (event.button !== 2) return;
    event.preventDefault();
    const destination =
      source === "side"
        ? isExtraDeckCard(card.data.type ?? 0)
          ? "extra"
          : "main"
        : "side";
    onChange(card, source, destination, index);
  };
  const onReset = () => {
    setDeck(initialDeck);
    message.info("重置成功");
  };
  const onSummit = () => {
    sendUpdateDeck(container.conn, deck);
    sideStore.setSideDeck(deck);
  };

  useEffect(() => {
    if (stage === SideStage.SIDE_CHANGED) {
      message.info("副卡组更换成功，请耐心等待其他玩家更换卡组");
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

  return (
    <DndProvider options={HTML5toTouch}>
      <div className={styles.container}>
        <div className={styles.sider}>
          <Chat />
        </div>
        <div className={styles.content}>
          <div className={styles["deck-container"]}>
            <Space className={styles.title}>
              <div>
                <h1>{t("SideZone")}</h1>
                <p>拖动或右键卡片更换副卡组</p>
              </div>
              <Space style={{ marginRight: 6 }}>
                <Button
                  type="text"
                  size="small"
                  icon={<UndoOutlined />}
                  onClick={onReset}
                >
                  重置
                </Button>
                <Button
                  type="primary"
                  size="small"
                  icon={<CheckOutlined />}
                  disabled={stage > SideStage.SIDE_CHANGING}
                  onClick={onSummit}
                >
                  确定
                </Button>
              </Space>
            </Space>
            <ScrollableArea className={styles["deck-zone"]}>
              {(["main", "extra", "side"] as const).map((type) => (
                <DeckZone
                  heading={t(
                    { main: "MainZone", extra: "ExtraZone", side: "SideZone" }[
                      type
                    ],
                  )}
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
          </div>
        </div>
        <div className={styles["detail-container"]}>
          <CardDetail code={selectedCard} open />
        </div>
      </div>
      <TpModal />
    </DndProvider>
  );
};
