import {
  ArrowRightOutlined,
  MoreOutlined,
  UserOutlined,
} from "@ant-design/icons";
import { App, Dropdown, Pagination } from "antd";
import React, { memo, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { type INTERNAL_Snapshot as Snapshot, useSnapshot } from "valtio";

import { MdproDeckLike } from "@/api/mdproDeck/schema";
import { useConfig } from "@/config";
import { accountStore } from "@/stores";
import { deckDraftStore } from "@/stores/deckDraftStore";
import { mdproDeckStore } from "@/stores/mdproDeckStore";
import { IconFont, Loading } from "@/ui/Shared";

import styles from "./index.module.scss";

const { assetsPath } = useConfig();

export const DeckResults: React.FC = memo(() => {
  const snap = useSnapshot(mdproDeckStore.state);
  const { user } = useSnapshot(accountStore);
  const { message } = App.useApp();
  const { t: i18n } = useTranslation("DeckResults");
  useEffect(() => {
    mdproDeckStore.setAccount(user);
    if (!mdproDeckStore.state.loaded) void mdproDeckStore.load();
  }, [user]);
  useEffect(() => {
    if (snap.error) message.error(snap.error);
  }, [snap.errorRevision, snap.error, message]);

  const onChangePage = (page: number) => void mdproDeckStore.setPage(page);

  return (
    <>
      {snap.loaded ? (
        snap.decks.length ? (
          <div className={styles.container}>
            <div className={styles["search-decks"]}>
              {snap.decks.map((deck) => (
                <MdproDeckBlock
                  key={deck.deckId}
                  deck={deck}
                  onlyMine={snap.onlyMine}
                />
              ))}
            </div>
            <div className={styles.pager}>
              <Pagination
                current={snap.page}
                onChange={onChangePage}
                total={snap.total}
                pageSize={mdproDeckStore.pageSize}
                showLessItems
                showSizeChanger={false}
                hideOnSinglePage
              />
            </div>
          </div>
        ) : (
          <div className={styles.empty}>
            <IconFont type="icon-empty" size={40} />
            <div>{i18n("NoDeckGroupFound")}</div>
          </div>
        )
      ) : (
        <div className={styles.empty}>
          <Loading />
        </div>
      )}
    </>
  );
});

const MdproDeckBlock: React.FC<{
  deck: Snapshot<MdproDeckLike>;
  onlyMine: boolean;
}> = ({ deck, onlyMine }) => {
  const { message, modal } = App.useApp();
  const deleting = useRef(false);
  const { t } = useTranslation("BuildDeck");
  const fallback = `${assetsPath}/deck-cases/DeckCase0001_L.png`;

  const onDelete = async (ownerId: number | undefined) => {
    if (deleting.current) return;
    const owner = accountStore.user;
    if (!owner || owner.id !== ownerId) {
      const text = t("AccountChangedBeforeDelete");
      message.error(text);
      throw new Error(text);
    }
    deleting.current = true;
    try {
      mdproDeckStore.setAccount(owner);
      const result = await mdproDeckStore.delete(deck.deckId);
      message[result.ok ? "success" : "error"](result.message);
      if (!result.ok) throw new Error(result.message);
    } finally {
      deleting.current = false;
    }
  };

  const items = [];
  if (onlyMine) {
    items.push({
      key: 0,
      label: t("DeleteDeck"),
      danger: true,
      onClick: () => {
        const ownerId = accountStore.user?.id;
        modal.confirm({
          title: t("DeckSelect:DeleteCloud"),
          content: (
            <>
              <p>{t("DeckSelect:DeleteCloudNamed", { name: deck.deckName })}</p>
              <p>{t("DeckSelect:DeleteCloudWarning")}</p>
            </>
          ),
          okText: t("DeckSelect:ConfirmDeleteCloud"),
          cancelText: t("DeckSelect:Cancel"),
          okButtonProps: { danger: true },
          onOk: () => onDelete(ownerId),
        });
      },
    });
  }

  return (
    <Dropdown
      menu={{
        items,
      }}
      disabled={!onlyMine}
      trigger={["contextMenu"]}
    >
      <div className={styles.resultRow}>
        <button
          type="button"
          data-testid="mdpro-online-deck"
          data-deck-id={deck.deckId}
          className={styles["mdpro-deck"]}
          onClick={() => {
            const select = async (discard = false) => {
              try {
                const result = await deckDraftStore.preview(
                  deck.deckId,
                  discard,
                );
                if (result === "confirm")
                  modal.confirm({
                    title: t("UnsavedDeck"),
                    content: t("OpenDiscardsEdits"),
                    okText: t("DiscardAndOpen"),
                    cancelText: t("KeepEditing"),
                    onOk: () => select(true),
                  });
              } catch (error) {
                message.error(
                  error instanceof Error ? error.message : t("LoadDeckRetry"),
                );
              }
            };
            void select();
          }}
        >
          <span className={styles.caseArt}>
            <img
              alt=""
              loading="lazy"
              src={
                deck.deckCase
                  ? `${assetsPath}/deck-cases/DeckCase${String(deck.deckCase)
                      .slice(-4)
                      .padStart(4, "0")}_L.png`
                  : fallback
              }
              onError={(event) => {
                if (event.currentTarget.getAttribute("src") !== fallback)
                  event.currentTarget.src = fallback;
              }}
            />
          </span>
          <span className={styles.text}>
            <strong title={deck.deckName}>{deck.deckName}</strong>
            <small title={deck.deckContributor}>
              <UserOutlined aria-hidden />
              {deck.deckContributor}
            </small>
          </span>
          <ArrowRightOutlined className={styles.openArrow} aria-hidden />
        </button>
        {onlyMine && (
          <Dropdown menu={{ items }} trigger={["click"]}>
            <button
              type="button"
              className={styles.more}
              aria-label={t("DeckActions")}
            >
              <MoreOutlined />
            </button>
          </Dropdown>
        )}
      </div>
    </Dropdown>
  );
};
