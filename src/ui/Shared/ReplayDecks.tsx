import { useTranslation } from "react-i18next";
import { proxy, useSnapshot } from "valtio";

import { deckStore, replayStore } from "@/stores";
import { downloadDeckAsYDK } from "@/ui/BuildDeck/utils";
import { Button, Space, Tag, useFeedback } from "@/ui/controls";
import { cancelOnRightClick } from "@/ui/Duel/cancelOnRightClick";

import { LobbyDialog } from "./LobbyDialog";

const state = proxy({ open: false });
export const openReplayDecks = () => {
  state.open = true;
};

export const ReplayDecks = ({ rightClickCancelable = false }) => {
  const { open } = useSnapshot(state);
  const { decks, deckError } = useSnapshot(replayStore);
  const { t } = useTranslation("ReplayModal");
  const { message } = useFeedback();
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
      width={600}
      centered
    >
      <p>{t("ReplayDecksDescription")}</p>
      {deckError && <p role="alert">{deckError}</p>}
      {!decks.length && <p>{t("ReplayDecksUnavailable")}</p>}
      {decks.map((deck, index) => (
        <div
          key={index}
          data-testid="replay-extracted-deck"
          style={{ padding: "12px 0", borderTop: "1px solid #82928b55" }}
        >
          <strong>
            {t("ReplayDeckGame", { game: deck.game, player: deck.player })}
          </strong>{" "}
          <Tag color={deck.complete ? "green" : "orange"}>
            {deck.complete
              ? t("ReplayDeckComplete")
              : t("ReplayDeckIncomplete")}
          </Tag>
          <p>
            {t("ReplayDeckCounts", {
              main: deck.main.length,
              expectedMain: deck.expectedMain,
              extra: deck.extra.length,
              expectedExtra: deck.expectedExtra,
            })}
          </p>
          <Space wrap>
            <Button
              disabled={
                !deck.complete || (!deck.main.length && !deck.extra.length)
              }
              onClick={() => downloadDeckAsYDK(replayStore.decks[index])}
            >
              {t("DeckSelect:ExportYdk")}
            </Button>
            <Button
              disabled={
                !deck.complete || (!deck.main.length && !deck.extra.length)
              }
              onClick={async () => {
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
              }}
            >
              {t("ReplayDeckSaveLocally")}
            </Button>
          </Space>
        </div>
      ))}
    </LobbyDialog>
  );
};
