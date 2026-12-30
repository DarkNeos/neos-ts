import { isEqual } from "lodash-es";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";
import { useSnapshot } from "valtio";

import { currentUIContainer } from "@/container/compat";
import { type IDeck } from "@/stores";
import { deckLibraryStore } from "@/stores/deckLibraryStore";
import {
  inviteOpponent,
  opponentState,
  stopOpponent,
} from "@/ui/Agent/opponent";
import { Button, Select, useFeedback } from "@/ui/controls";
import { DeckLibraryPicker } from "@/ui/Shared/DeckLibraryPicker";

import styles from "./SinglePlayerContent.module.scss";

function sizes(deck?: Pick<IDeck, "main" | "extra" | "side">) {
  return deck
    ? [deck.main.length, deck.extra.length, deck.side.length].join(" / ")
    : "";
}
export function HarnessInvite() {
  const { t } = useTranslation("Match");
  const { message } = useFeedback();
  const { entries, selectedEntry, selectingId } = useSnapshot(deckLibraryStore);
  const { stage, reason } = useSnapshot(opponentState);
  const [id, setId] = useState("");
  const [deck, setDeck] = useState<IDeck>();
  const [reading, setReading] = useState(false);
  const version = useRef(0);
  useEffect(
    () => () => {
      version.current++;
    },
    [],
  );
  const locked =
    stage === "invited" || stage === "hosting" || stage === "joining";
  const source = (cloud: boolean) =>
    t(cloud ? "DeckSelect:CloudGroup" : "DeckSelect:LocalGroup");
  const read = async (id: string) => {
    const token = ++version.current;
    setId(id);
    setDeck(undefined);
    setReading(true);
    try {
      const found = await deckLibraryStore.readForPlay(
        id,
        () => token === version.current,
      );
      const entry = deckLibraryStore.entries.find((e) => e.id === id);
      if (token !== version.current) return;
      if (!found || !entry || entry.cached || !found.main.length) throw Error();
      setDeck({
        deckName: found.deckName,
        main: [...found.main],
        extra: [...found.extra],
        side: [...found.side],
      });
    } catch {
      if (token === version.current) message.error(t("DeckSelect:LoadFailed"));
    } finally {
      if (token === version.current) setReading(false);
    }
  };
  const guest = entries.find((e) => e.id === id);
  const valid = deck && guest && !guest.cached && isEqual(guest.deck, deck);
  return (
    <div className={styles.content}>
      <DeckLibraryPicker
        title={t("SelectedDeck")}
        testId="harness-host-deck"
        disabled={locked}
      />
      <label htmlFor="guest-deck">{t("GuestDeckLabel")}</label>
      <Select
        id="guest-deck"
        data-testid="harness-deck"
        showSearch
        optionFilterProp="label"
        placeholder={t("DeckSelect:Choose")}
        value={id || null}
        loading={reading}
        disabled={locked}
        options={entries.map((e) => ({
          value: e.id,
          label: e.deckName + " · " + source(e.source === "cloud"),
        }))}
        onChange={(v) => void read(String(v))}
      />
      <section className={styles.preview}>
        <div className={styles.heading}>
          <strong>Koishi · {t("CustomRoomContent:SingleMatchMode")}</strong>
          <span>
            {["main", "extra", "side"]
              .map((z) => t("AIDeckZone_" + z))
              .join(" / ")}
          </span>
        </div>
        <div className={styles.line}>
          <span>
            {t("WaitRoom:Self")} · {selectedEntry?.deckName} ·{" "}
            {source(selectedEntry?.source === "cloud")}
          </span>
          <b>{sizes(selectedEntry?.deck as IDeck)}</b>
        </div>
        <div className={styles.line}>
          <span>
            {t("Harness")} · {guest?.deckName ?? "—"}{" "}
            {guest && " · " + source(guest.source === "cloud")}
          </span>
          <b>{sizes(deck)}</b>
        </div>
      </section>
      <small>{t("HarnessNote")}</small>
      {locked ? (
        <>
          <span role="status">{t("Harness_" + stage)}</span>
          <Button onClick={stopOpponent}>{t("HarnessCancel")}</Button>
        </>
      ) : (
        <>
          {reason && reason !== "Stopped" && (
            <span role="alert">{t("Harness_" + reason)}</span>
          )}
          {deck && !valid && <span role="alert">{t("HarnessChange")}</span>}
          <Button
            type="primary"
            data-testid="harness-invite"
            disabled={
              !valid ||
              !selectedEntry?.deck?.main.length ||
              !!selectingId ||
              reading
            }
            onClick={() => {
              const saved = deckLibraryStore.entries.find((e) => e.id === id);
              if (
                !deck ||
                !saved ||
                saved.cached ||
                !isEqual(saved.deck, deck) ||
                !inviteOpponent(deck)
              )
                message.error(t("HarnessChange"));
            }}
          >
            {t("HarnessInvite")}
          </Button>
        </>
      )}
    </div>
  );
}

export function OpponentStatus() {
  const { t } = useTranslation("Match");
  const { pathname } = useLocation();
  const { stage, reason } = useSnapshot(opponentState);
  const { message } = useFeedback();
  useEffect(() => {
    if (
      pathname.startsWith("/match") &&
      stage === "stopped" &&
      reason &&
      reason !== "Stopped"
    )
      message.error(t("Harness_" + reason));
  }, [stage, reason, pathname, t, message]);
  if (
    currentUIContainer()?.source !== "harness-host" ||
    !stage ||
    !["/duel", "/waitroom"].includes(pathname) ||
    stage === "finished"
  )
    return null;
  return createPortal(
    <aside className={styles.status} role="status">
      {reason ? t("Harness_" + reason) : t("Harness")}
      {!reason && (
        <Button size="small" data-testid="harness-stop" onClick={stopOpponent}>
          {t("HarnessStop")}
        </Button>
      )}
    </aside>,
    document.body,
  );
}
