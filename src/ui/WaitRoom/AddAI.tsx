import {
  ReloadOutlined,
  RobotOutlined,
  SearchOutlined,
  SwapOutlined,
} from "@ant-design/icons";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSnapshot } from "valtio";

import { sendChat } from "@/api";
import { useConfig } from "@/config";
import { currentUIContainer, getUIContainer } from "@/container/compat";
import { normalizeWebSocketAddress } from "@/infra/stream";
import { queryRoomAIs } from "@/middleware/roomAI";
import type { RoomAI } from "@/service/room/aiMenu";
import { roomStore } from "@/stores";
import { connectionStore } from "@/stores/connectionStore";
import { Button, Input, useFeedback } from "@/ui/controls";
import { LobbyDialog } from "@/ui/Shared/LobbyDialog";

import styles from "./AddAI.module.scss";

export function AddAI() {
  const { t } = useTranslation("WaitRoom");
  const { phase } = useSnapshot(connectionStore);
  const container = getUIContainer();
  const [owner, setOwner] = useState<typeof container>();
  const server = useConfig().servers.find(
    ({ ip, port }) =>
      container.conn.ws.url === normalizeWebSocketAddress(`${ip}:${port}`),
  );
  if (phase !== "connected" || server?.name.startsWith("mycard-")) return null;

  return (
    <>
      <Button
        icon={<RobotOutlined />}
        aria-haspopup="dialog"
        onClick={() => setOwner(container)}
      >
        {t("AddAI")}
      </Button>
      {owner === container && (
        <AIPicker
          url={server?.name === "408" ? undefined : container.conn.ws.url}
          close={() => setOwner(undefined)}
          send={(command) =>
            currentUIContainer() === owner &&
            connectionStore.phase === "connected" &&
            roomStore.canAddAI &&
            sendChat(owner.conn, command)
          }
        />
      )}
    </>
  );
}

function AIPicker({
  url,
  close,
  send,
}: {
  url?: string;
  close: () => void;
  send: (command: string) => boolean;
}) {
  const { t } = useTranslation("WaitRoom");
  const { message } = useFeedback();
  const [bots, setBots] = useState<RoomAI[] | null>();
  const [refresh, setRefresh] = useState(0);
  const [search, setSearch] = useState("");
  const submitted = useRef(false);

  useEffect(() => {
    if (!url) {
      setBots(null);
      return;
    }
    const request = new AbortController();
    queryRoomAIs(url, request.signal, refresh > 0).then(
      (list) => {
        if (!request.signal.aborted) setBots(list);
      },
      () => {
        if (!request.signal.aborted) setBots(null);
      },
    );
    return () => request.abort();
  }, [url, refresh]);

  const choose = (bot?: RoomAI) => {
    if (submitted.current || (bot && !bot.identifier)) return;
    submitted.current = true;
    if (!send(bot ? `/ai ${bot.identifier}` : "/ai")) {
      message.error(t("AddAIFailed"));
    }
    close();
  };
  const term = search.trim().toLowerCase();
  const results = bots?.filter(({ name, deck }) =>
    `${name} ${deck}`.toLowerCase().includes(term),
  );

  return (
    <LobbyDialog open title={t("AddAI")} onCancel={close} footer={null}>
      <div className={styles.picker}>
        <div className={styles.toolbar}>
          <Input
            prefix={<SearchOutlined aria-hidden />}
            aria-label={t("SearchAI")}
            placeholder={t("SearchAI")}
            value={search}
            disabled={!bots}
            onChange={(event) => setSearch(event.target.value)}
            allowClear
          />
          {url && (
            <Button
              icon={<ReloadOutlined />}
              aria-label={t("RefreshAI")}
              title={t("RefreshAI")}
              loading={bots === undefined}
              onClick={() => {
                setBots(undefined);
                setRefresh((n) => n + 1);
              }}
            />
          )}
          <Button
            type="primary"
            icon={<SwapOutlined />}
            onClick={() => choose()}
          >
            {t("Match:RandomAI")}
          </Button>
        </div>
        {results ? (
          <div className={styles.list} data-testid="room-ai-list">
            {!results.length && <p role="status">{t("Match:AINotFound")}</p>}
            {results.map((bot) => (
              <Button
                key={bot.title}
                type="text"
                disabled={!bot.identifier}
                onClick={() => choose(bot)}
              >
                <strong>{bot.name}</strong>
                <span>{bot.deck}</span>
                {!bot.identifier && <small>{t("AmbiguousAI")}</small>}
              </Button>
            ))}
          </div>
        ) : (
          <p role="status">
            {bots === null
              ? t("AIListUnavailable")
              : t("SystemSettings:Loading")}
          </p>
        )}
      </div>
    </LobbyDialog>
  );
}
