import { DownOutlined } from "@ant-design/icons";
import React, {
  ChangeEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";
import { useSnapshot } from "valtio";

import { forbidden, sendChat } from "@/api";
import { useConfig } from "@/config";
import { formatServerAddress } from "@/config/server";
import { normalizeWebSocketAddress, WebSocketStream } from "@/infra";
import { isCustomAIRoom } from "@/service/room/aiMenu";
import {
  buildRoomCode,
  classicServers,
  createRoomCodeFallbackName,
  initialRoomCodeOptions,
  isClassicServer,
  ROOM_CODE_MAX_LENGTH,
  type RoomCodeIssue,
  type RoomCodeOptions,
  supportsRoomCode,
} from "@/service/room/roomCode";
import { accountStore, roomStore } from "@/stores";
import { Button, Input, Select, useFeedback } from "@/ui/controls";
import i18next from "@/ui/I18N/resources";
import { LobbyDialog } from "@/ui/Shared/LobbyDialog";

import { AdvancedRoomOptions } from "../AdvancedRoomOptions";
import classicStyles from "../classic/index.module.scss";
import { connectSrvpro, disconnectSession } from "../util";
import styles from "./index.module.scss";

const NeosConfig = useConfig();
const serverConfig = NeosConfig.servers;

const KOISHI_INDEX = 0;
const PRERELEASE_INDEX = 3;
const CUSTOM_SERVER = -1;
const CUSTOM_SERVER_ADDRESS_KEY = "neos.customServerAddress";

const {
  defaults: { defaultPlayer, defaultPassword },
  automation: { isAiMode },
} = useConfig();

export function createRoomDraft(
  serverId: number,
  nickname: string | undefined,
  customAddress: string,
) {
  return {
    serverId,
    nickname,
    customAddress,
    passwd: defaultPassword,
    advancedOpen: false,
    advanced: initialRoomCodeOptions,
    advancedApplied: false,
    roomName: "",
    fallbackName: createRoomCodeFallbackName(),
  };
}

export type RoomDraft = ReturnType<typeof createRoomDraft>;

// Only the ordinary draft owns the saved endpoint. A temporary address must
// never replace the destination associated with an ordinary room password.
export function useCustomRoomDraft(nickname?: string) {
  const [draft, setDraft] = useState(() => {
    let address = "";
    try {
      address = localStorage.getItem(CUSTOM_SERVER_ADDRESS_KEY) ?? "";
    } catch {
      // Storage can be unavailable in private browsing.
    }
    return createRoomDraft(KOISHI_INDEX, nickname, address);
  });
  const { customAddress } = draft;
  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_SERVER_ADDRESS_KEY, customAddress);
    } catch {
      // 浏览器禁用本地存储时，仍可填写地址并连接。
    }
  }, [customAddress]);

  return [draft, setDraft] as const;
}

interface Props {
  open: boolean;
  temporary: boolean;
  draft: RoomDraft;
  onChange: (draft: RoomDraft) => void;
  onClose: () => void;
}

export const MatchModal: React.FC<Props> = ({
  open,
  temporary,
  draft,
  onChange: changeDraft,
  onClose,
}) => {
  const { message } = useFeedback();
  const { user } = useSnapshot(accountStore);
  const { errorMsg } = useSnapshot(roomStore);
  const location = useLocation();
  const {
    serverId,
    nickname,
    customAddress,
    passwd,
    advancedOpen,
    advanced,
    advancedApplied,
    roomName,
    fallbackName,
  } = draft;
  // rc-dialog retains the last open draft and its callbacks during exit.
  const interactive = useRef(open);
  useLayoutEffect(() => {
    interactive.current = open;
  }, [open]);
  const onChange = (next: RoomDraft) => {
    if (interactive.current) changeDraft(next);
  };
  const update = (patch: Partial<RoomDraft>) =>
    onChange({ ...draft, ...patch });
  const player =
    nickname ??
    (user?.username || defaultPlayer || i18next.t("MatchModal:Guest"));
  const [addressError, setAddressError] = useState("");
  const pendingJoin = useRef<AbortController>();
  // The lobby can remain mounted behind the closing route veil after Back.
  useLayoutEffect(
    () => () => pendingJoin.current?.abort(),
    [location.pathname],
  );
  const [confirmLoading, setConfirmLoading] = useState(false);
  const { t: i18n } = useTranslation("MatchModal");
  const isCustomServer = serverId === CUSTOM_SERVER;
  const serverName = serverConfig[serverId]?.name;
  const classic = isClassicServer(serverName);
  const is1103 = serverName === "1103";
  const roomCodeSupported = supportsRoomCode(serverName);
  // Only these presets have a confirmed L menu for guests returning to a room.
  const roomListSupported =
    serverName === "koishi" || serverName === "pre-release";
  const serverAddress = isCustomServer
    ? customAddress
    : normalizeWebSocketAddress(genServerAddress(serverId));
  const composeRoom = (options: RoomCodeOptions, name: string) =>
    buildRoomCode(options, name, fallbackName, forbidden.items.length, classic);
  const roomCodeBuild = composeRoom(advanced, roomName);
  const roomCodeIssues: RoomCodeIssue[] = [];
  if (roomCodeSupported) {
    if (advancedApplied)
      roomCodeIssues.push(
        ...roomCodeBuild.issues.filter((issue) => issue.field !== "password"),
      );
    if (passwd.length > ROOM_CODE_MAX_LENGTH)
      roomCodeIssues.push({
        field: "password",
        kind: "tooLong",
        length: passwd.length,
      });
  }

  const handlePlayerChange = (event: ChangeEvent<HTMLInputElement>) => {
    update({ nickname: event.target.value });
  };
  const handleServerChange = (value: number) => {
    if (value === serverId) return;
    setAddressError("");
    onChange(createRoomDraft(value, nickname, customAddress));
  };
  const handlePasswdChange = (event: ChangeEvent<HTMLInputElement>) => {
    update({ passwd: event.target.value });
  };
  const applyRoomCode = (next: RoomCodeOptions, name = roomName) => {
    update({
      advanced: next,
      roomName: name,
      advancedApplied: true,
      passwd: composeRoom(next, name).password,
    });
  };
  const changeRoomName = (name: string) => applyRoomCode(advanced, name);
  const toggleAdvanced = () => {
    const prefill = !advancedOpen && !roomName.trim() && passwd.trim();
    update({
      advancedOpen: !advancedOpen,
      roomName: prefill ? passwd.slice(passwd.lastIndexOf("#") + 1) : roomName,
    });
  };
  const send408Hint = (conn: WebSocketStream) => {
    setTimeout(() => sendChat(conn, i18next.t("MatchModal:LegacyHint")), 1000);
  };

  const joinRoom = async () => {
    if (roomStore.joined) return;
    if (roomCodeIssues.length > 0) {
      message.error(
        roomCodeIssues.some((issue) => issue.field === "password")
          ? i18n("PasswordTooLong", {
              length: passwd.length,
              max: ROOM_CODE_MAX_LENGTH,
            })
          : i18n("AdvancedInvalid"),
      );
      return;
    }
    let address: string;
    try {
      address = normalizeWebSocketAddress(serverAddress);
      setAddressError("");
    } catch (error) {
      setAddressError(
        error instanceof Error ? error.message : i18next.t("Errors:BadAddress"),
      );
      return;
    }
    const request = new AbortController();
    pendingJoin.current = request;
    setConfirmLoading(true);
    try {
      await connectSrvpro({
        source: "custom",
        signal: request.signal,
        player:
          player.trim() ||
          accountStore.user?.username ||
          i18next.t("MatchModal:Guest"),
        ip: address,
        passWd: passwd,
        rematch: isCustomAIRoom(passwd)
          ? {
              kind:
                roomListSupported && !passwd.includes("$") ? "listed" : "named",
            }
          : undefined,
        allowRoomAI: !is1103,
        allowSpectatorSwitch: !is1103,
        customOnConnected: serverName === "408" ? send408Hint : undefined,
      });
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : i18n("Match:ConnectionFailed"),
      );
    } finally {
      if (pendingJoin.current === request) {
        pendingJoin.current = undefined;
        setConfirmLoading(false);
      }
    }
  };

  useEffect(() => {
    // 如果开启了AI模式，直接进入房间
    if (isAiMode) {
      joinRoom();
    }
  }, []);

  useEffect(() => {
    // 出现错误
    if (errorMsg !== undefined && errorMsg !== "") {
      message.error(errorMsg);
      setConfirmLoading(false);
      roomStore.errorMsg = undefined;
    }
  }, [errorMsg]);

  return (
    <LobbyDialog
      open={open}
      className={classic ? classicStyles.dialog : undefined}
      data-era={classic ? serverName : undefined}
      showEmblem={!classic}
      title={
        classic
          ? i18n("ClassicRoom", {
              environment: i18n(`Match:Classic${serverName}`),
            })
          : i18n("PleaseEnterCustomRoomInformation")
      }
      onCancel={() => {
        // The closing animation may outlast the server's confirmation.
        if (!interactive.current || roomStore.joined) return;
        interactive.current = false;
        disconnectSession();
        setConfirmLoading(false);
        setAddressError("");
        onClose();
      }}
      footer={
        <Button
          type="primary"
          data-testid="match-modal-join"
          onClick={() => {
            if (interactive.current) void joinRoom();
          }}
          loading={confirmLoading}
        >
          {i18n("JoinRoom")}
        </Button>
      }
      confirmLoading={confirmLoading}
      centered
    >
      <div className={styles["inputs-container"]}>
        <div className={styles.field}>
          <label htmlFor="match-server">{i18n("Server")}</label>
          <Select
            id="match-server"
            popupClassName={classic ? classicStyles.menu : undefined}
            data-testid="match-modal-server"
            aria-label={i18n("Server")}
            disabled={confirmLoading}
            value={serverId}
            options={[
              {
                value: KOISHI_INDEX,
                label: i18n("KoishiServer"),
              },
              {
                value: PRERELEASE_INDEX,
                label: i18n("UltraPreemptiveServer"),
              },
              ...classicServers.flatMap((name) => {
                const value = serverConfig.findIndex(
                  (server) => server.name === name,
                );
                return value === -1 ? [] : [{ value, label: i18n(name) }];
              }),
              {
                value: CUSTOM_SERVER,
                label: i18n("CustomServer"),
              },
            ]}
            onChange={handleServerChange}
          />
        </div>
        <div className={styles["server-address"]}>
          <label htmlFor="match-server-address">{i18n("ServerAddress")}</label>
          <Input
            id="match-server-address"
            data-testid="match-modal-server-address"
            value={serverAddress}
            readOnly={!isCustomServer}
            disabled={confirmLoading}
            placeholder={i18n("ServerAddressPlaceholder")}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            status={addressError ? "error" : undefined}
            aria-invalid={!!addressError}
            aria-describedby={
              addressError
                ? "match-server-address-error"
                : isCustomServer
                ? "match-server-address-hint"
                : undefined
            }
            onChange={(event) => {
              update({ customAddress: event.target.value });
              setAddressError("");
            }}
          />
          {addressError ? (
            <div
              id="match-server-address-error"
              className={styles["address-error"]}
              role="alert"
            >
              {addressError}
            </div>
          ) : isCustomServer ? (
            <div
              id="match-server-address-hint"
              className={styles["address-hint"]}
            >
              {i18n(temporary ? "TemporaryServerHint" : "CustomServerHint")}
            </div>
          ) : null}
        </div>
        <div className={styles.field}>
          <label htmlFor="match-player">{i18n("PlayerNickname")}</label>
          <Input
            id="match-player"
            data-testid="match-modal-player"
            type="text"
            placeholder={i18n("PlayerNickname")}
            value={player}
            onChange={handlePlayerChange}
            required
          />
        </div>
        <div className={styles.field}>
          <label htmlFor="match-password">{i18n("RoomPasswordOptional")}</label>
          <Input
            id="match-password"
            data-testid="match-modal-password"
            type="text"
            autoCorrect="off"
            placeholder={i18n("RoomPasswordOptional")}
            value={passwd}
            aria-invalid={
              (roomCodeSupported && passwd.length > ROOM_CODE_MAX_LENGTH) ||
              undefined
            }
            aria-describedby={
              roomCodeSupported && passwd.length > ROOM_CODE_MAX_LENGTH
                ? "match-password-length-error"
                : undefined
            }
            onChange={handlePasswdChange}
          />
          {roomCodeSupported &&
            passwd.length > ROOM_CODE_MAX_LENGTH &&
            !advancedOpen && (
              <div
                id="match-password-length-error"
                className={styles["address-error"]}
                role="alert"
              >
                {i18n("PasswordTooLong", {
                  length: passwd.length,
                  max: ROOM_CODE_MAX_LENGTH,
                })}
              </div>
            )}
        </div>
        {roomCodeSupported && (
          <div className={styles.advanced}>
            <Button
              type="text"
              className={styles.advancedToggle}
              data-testid="match-advanced-toggle"
              aria-expanded={advancedOpen}
              aria-controls="match-advanced-panel"
              icon={
                <DownOutlined rotate={advancedOpen ? 180 : 0} aria-hidden />
              }
              onClick={toggleAdvanced}
            >
              {i18n("AdvancedOptions")}
            </Button>
            {advancedOpen && (
              <AdvancedRoomOptions
                classic={classic}
                value={advanced}
                roomName={roomName}
                password={passwd}
                issues={roomCodeIssues}
                onChange={(next) => applyRoomCode(next)}
                onRoomNameChange={changeRoomName}
              />
            )}
          </div>
        )}
      </div>
    </LobbyDialog>
  );
};

const genServerAddress = (id: number) => {
  return formatServerAddress(serverConfig[id]);
};
