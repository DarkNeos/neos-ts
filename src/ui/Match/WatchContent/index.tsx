import { CheckOutlined, EyeOutlined, SearchOutlined } from "@ant-design/icons";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import useWebSocket, { ReadyState } from "react-use-websocket";

import { getUserInfo, type Room } from "@/api";
import { useConfig } from "@/config";
import { Avatar, Empty, Input, Spin, useFeedback } from "@/ui/controls";

import styles from "./index.module.scss";

const watchUrl = new URL(useConfig().athleticWatchUrl);
watchUrl.searchParams.set("filter", "started");
type WatchEvent =
  | { event: "init"; data: Room[] }
  | { event: "create" | "update"; data: Room }
  | { event: "delete"; data: string };

function Player({ name, avatar }: { name: string; avatar?: string }) {
  const [fetched, setFetched] = useState<string>();
  useEffect(() => {
    let active = true;
    setFetched(undefined);
    if (name && !avatar)
      void getUserInfo(name)
        .then((info) => {
          if (active) setFetched(info?.avatar);
        })
        .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [name, avatar]);
  return (
    <span className={styles.player}>
      <Avatar shape="square" src={avatar || fetched} aria-hidden>
        {Array.from(name)[0]}
      </Avatar>
      <span>{name}</span>
    </span>
  );
}

export function WatchContent({
  selected,
  onSelect,
}: {
  selected?: string;
  onSelect: (id?: string) => void;
}) {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [query, setQuery] = useState("");
  const { message } = useFeedback();
  const { t } = useTranslation("WatchContent");
  const { readyState } = useWebSocket(watchUrl.toString(), {
    onMessage: (event) => {
      const info: WatchEvent = JSON.parse(event.data);
      switch (info.event) {
        case "init":
          setRooms(info.data);
          break;
        case "create":
          setRooms((prev) => [
            ...prev.filter((r) => r.id !== info.data.id),
            info.data,
          ]);
          break;
        case "update":
          setRooms((prev) =>
            prev.map((r) =>
              r.id === info.data.id ? { ...r, ...info.data } : r,
            ),
          );
          break;
        case "delete":
          setRooms((prev) => prev.filter((r) => r.id !== info.data));
          break;
      }
    },
    onError: () => message.error(t("ConnectionFailed")),
  });
  useEffect(() => {
    if (selected && !rooms.some((r) => r.id === selected)) onSelect(undefined);
  }, [rooms, selected, onSelect]);
  const search = query.trim().toLowerCase();
  const visible = rooms.filter(
    (r) =>
      r.users
        ?.slice(0, 2)
        .some((player) => player.username.toLowerCase().includes(search)),
  );
  return (
    <div className={styles.watch}>
      <Input
        prefix={<SearchOutlined aria-hidden />}
        aria-label={t("SearchRoomByPlayerUsername")}
        placeholder={t("SearchRoomByPlayerUsername")}
        allowClear
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div
        className={styles.rooms}
        aria-busy={readyState === ReadyState.CONNECTING}
      >
        {readyState === ReadyState.CONNECTING ? (
          <Spin />
        ) : !visible.length ? (
          <Empty />
        ) : (
          visible.map((r) => (
            <button
              key={r.id}
              type="button"
              disabled={!r.id}
              aria-pressed={!!r.id && r.id === selected}
              className={styles.room}
              onClick={() => onSelect(r.id)}
            >
              <span className={styles.duelists}>
                <Player
                  name={r.users?.[0]?.username ?? "—"}
                  avatar={r.users?.[0]?.avatar}
                />
                <b>{t("Versus")}</b>
                <Player
                  name={r.users?.[1]?.username ?? "—"}
                  avatar={r.users?.[1]?.avatar}
                />
              </span>
              <span className={styles.mode}>{t("RankedMatch")}</span>
              {selected === r.id ? (
                <CheckOutlined aria-hidden />
              ) : (
                <EyeOutlined aria-hidden />
              )}
            </button>
          ))
        )}
      </div>
    </div>
  );
}
