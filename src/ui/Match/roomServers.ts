import { useTranslation } from "react-i18next";

import { useConfig } from "@/config";
import { formatServerAddress } from "@/config/server";
import { normalizeWebSocketAddress } from "@/infra";
import { supportsRoomCode } from "@/service/room/roomCode";

const { servers } = useConfig();
export const CUSTOM_SERVER = -1;
export const KOISHI_INDEX = servers.findIndex((s) => s.name === "koishi");

// MyCard matchmaking and private rooms require the account-specific handshake.
export function useRoomServerOptions() {
  const { t } = useTranslation("MatchModal");
  const options = servers.flatMap(({ name }, value) => {
    if (!supportsRoomCode(name)) return [];
    const key =
      name === "koishi"
        ? "KoishiServer"
        : name === "pre-release"
        ? "UltraPreemptiveServer"
        : name;
    return [{ value, label: t(key) }];
  });
  return [...options, { value: CUSTOM_SERVER, label: t("CustomServer") }];
}

export function roomServerAddress(serverId: number, customAddress: string) {
  return normalizeWebSocketAddress(
    serverId === CUSTOM_SERVER
      ? customAddress
      : formatServerAddress(servers[serverId]),
  );
}
