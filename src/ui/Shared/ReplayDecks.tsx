import {
  DownloadOutlined,
  InfoCircleOutlined,
  SaveOutlined,
} from "@ant-design/icons";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { proxy, useSnapshot } from "valtio";

import { deckStore, replayStore } from "@/stores";
import { downloadDeckAsYDK } from "@/ui/BuildDeck/utils";
import { Button, Tag, useFeedback } from "@/ui/controls";
import { cancelOnRightClick } from "@/ui/Duel/cancelOnRightClick";

import { LobbyDialog } from "./LobbyDialog";
import styles from "./ReplayDecks.module.scss";

const state = proxy({ open: false });
export const openReplayDecks = () => {
  state.open = true;
};

export const ReplayDecks = ({ rightClickCancelable = false }) => {
  const { open } = useSnapshot(state);
  const { decks, deckError } = useSnapshot(replayStore);
  const { t } = useTranslation("ReplayModal");
  const { message } = useFeedback();

  const saveLocally = async (index: number) => {
    const source = replayStore.decks[index];
    let name = source.deckName;
    for (let suffix = 2; deckStore.get(name); suffix++)
      name = `${source.deckName} (${suffix})`;
    const saved = await deckStore.add({
      ...source,
      main: [...source.main],
      extra: [...source.extra],
      side: [],
      deckName: name,
    });
    if (saved) message.success(t("ReplayDeckSaved", { name }));
    else message.error(t("ReplayDeckSaveFailed"));
  };

  return (
    <LobbyDialog
      title={t("ReplayDecksTitle")}
      open={open}
      onCancel={() => {
        state.open = false;
      }}
      wrapProps={
        rightClickCancelable
          ? {
              onContextMenu: cancelOnRightClick(
                open ? () => (state.open = false) : undefined,
              ),
            }
          : undefined
      }
      footer={null}
      width={800}
      className={styles.dialog}
      flush
    >
      <div className={styles.content}>
        <p className={styles.note}>
          <InfoCircleOutlined aria-hidden />
          {t("ReplayDecksDescription")}
        </p>
        {deckError && <p role="alert">{deckError}</p>}
        {!decks.length && <p>{t("ReplayDecksUnavailable")}</p>}
        {decks.map((deck, index) => {
          const empty = !deck.main.length && !deck.extra.length;
          const disabled = !deck.complete || empty;
          return (
            <Fragment key={index}>
              {decks[index - 1]?.game !== deck.game && (
                <h3 className={styles.game}>
                  {t("ReplayDeckGame", { game: deck.game })}
                </h3>
              )}
              <div
                className={styles.deck}
                role="group"
                aria-label={deck.player}
                data-testid="replay-extracted-deck"
              >
                <strong dir="auto">{deck.player}</strong>
                <dl className={styles.counts}>
                  <div>
                    <dt>{t("BuildDeck:MainZone")}</dt>
                    <dd>
                      {deck.main.length} / {deck.expectedMain}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("BuildDeck:ExtraZone")}</dt>
                    <dd>
                      {deck.extra.length} / {deck.expectedExtra}
                    </dd>
                  </div>
                </dl>
                <div className={styles.status}>
                  <Tag color={disabled ? "orange" : "green"}>
                    {!deck.complete
                      ? t("ReplayDeckIncomplete")
                      : empty
                      ? t("ReplayDeckEmpty")
                      : t("ReplayDeckComplete")}
                  </Tag>
                </div>
                <div className={styles.actions}>
                  <Button
                    type="text"
                    icon={<DownloadOutlined />}
                    disabled={disabled}
                    onClick={() => downloadDeckAsYDK(replayStore.decks[index])}
                  >
                    {t("DeckSelect:ExportYdk")}
                  </Button>
                  <Button
                    icon={<SaveOutlined />}
                    disabled={disabled}
                    onClick={() => saveLocally(index)}
                  >
                    {t("ReplayDeckSaveLocally")}
                  </Button>
                </div>
              </div>
            </Fragment>
          );
        })}
      </div>
    </LobbyDialog>
  );
};
