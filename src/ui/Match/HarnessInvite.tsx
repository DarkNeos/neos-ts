import { CopyOutlined } from "@ant-design/icons";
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
  opponent,
  opponentState,
  stopOpponent,
} from "@/ui/Agent/opponent";
import { Button, Input, Select, useFeedback } from "@/ui/controls";
import { DeckLibraryPicker } from "@/ui/Shared/DeckLibraryPicker";

import {
  CUSTOM_SERVER,
  KOISHI_INDEX,
  roomServerAddress,
  useRoomServerOptions,
} from "./roomServers";
import styles from "./SinglePlayerContent.module.scss";

export function HarnessInvite() {
  const { t } = useTranslation("Match");
  const { message } = useFeedback();
  const { entries, selectedEntry, selectingId } = useSnapshot(deckLibraryStore);
  const { stage, reason } = useSnapshot(opponentState);
  const servers = useRoomServerOptions();
  const [serverId, setServerId] = useState(KOISHI_INDEX);
  const [customAddress, setCustomAddress] = useState("");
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
  const copyPrompt = async () => {
    const invitation = opponent.pending();
    if (!invitation) return message.error(t("Harness_Expired"));
    try {
      await navigator.clipboard.writeText(
        t("HarnessPrompt", { inviteId: invitation.inviteId }),
      );
      message.success(t("DeckSelect:CopySuccessful"));
    } catch {
      message.error(t("DeckSelect:CopyFailed"));
    }
  };

  const custom = serverId === CUSTOM_SERVER;
  let address = "";
  let addressError = "";
  if (!custom || customAddress.trim()) {
    try {
      address = roomServerAddress(serverId, customAddress);
    } catch (error) {
      addressError =
        error instanceof Error ? error.message : t("Errors:BadAddress");
    }
  }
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
      <label htmlFor="harness-server">{t("MatchModal:Server")}</label>
      <Select
        id="harness-server"
        data-testid="harness-server"
        aria-label={t("MatchModal:Server")}
        value={serverId}
        options={servers}
        disabled={locked}
        onChange={setServerId}
      />
      {custom && (
        <Input
          data-testid="harness-server-address"
          aria-label={t("MatchModal:ServerAddress")}
          placeholder={t("MatchModal:ServerAddressPlaceholder")}
          value={customAddress}
          onChange={(event) => setCustomAddress(event.target.value)}
          disabled={locked}
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          status={addressError ? "error" : undefined}
          aria-invalid={!!addressError}
          aria-describedby={addressError ? "harness-address-error" : undefined}
        />
      )}
      {addressError && (
        <span role="alert" id="harness-address-error">
          {addressError}
        </span>
      )}
      {locked ? (
        <>
          <div className={styles.invitation}>
            <span role="status">{t("Harness_" + stage)}</span>
            {stage === "invited" && (
              <Button
                data-testid="harness-copy-prompt"
                icon={<CopyOutlined />}
                onClick={copyPrompt}
              >
                {t("HarnessCopyPrompt")}
              </Button>
            )}
          </div>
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
              !address ||
              !valid ||
              !selectedEntry?.deck?.main.length ||
              !!selectingId ||
              reading
            }
            onClick={() => {
              const saved = deckLibraryStore.entries.find((e) => e.id === id);
              if (
                !address ||
                !deck ||
                !saved ||
                saved.cached ||
                !isEqual(saved.deck, deck) ||
                !inviteOpponent(deck, address)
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
