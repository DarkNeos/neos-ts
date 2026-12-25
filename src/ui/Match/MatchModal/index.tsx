import { DownOutlined } from "@ant-design/icons";
import React, { ChangeEvent, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { proxy, useSnapshot } from "valtio";

import { forbidden, sendChat } from "@/api";
import { useConfig } from "@/config";
import { formatServerAddress } from "@/config/server";
import { normalizeWebSocketAddress, WebSocketStream } from "@/infra";
import {
  buildRoomCode,
  createRoomCodeFallbackName,
  initialRoomCodeOptions,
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
import { connectSrvpro, disconnectSession } from "../util";
import styles from "./index.module.scss";

const NeosConfig = useConfig();
const serverConfig = NeosConfig.servers;

const KOISHI_INDEX = 0;
const PRERELEASE_INDEX = 3;
const ENV_408 = 4;
const ENV_1103 = serverConfig.findIndex((server) => server.name === "1103");
const CUSTOM_SERVER = -1;
const CUSTOM_SERVER_ADDRESS_KEY = "neos.customServerAddress";

const {
  defaults: { defaultPlayer, defaultPassword },
  automation: { isAiMode },
} = useConfig();

interface Props {
  open?: boolean;
}

const defaultProps: Props = {
  open: false,
};

export const matchStore = proxy<Props>(defaultProps);

export const MatchModal: React.FC = ({}) => {
  const { message } = useFeedback();
  const { open } = useSnapshot(matchStore);
  const { user } = useSnapshot(accountStore);
  const { joined, errorMsg } = useSnapshot(roomStore);
  const location = useLocation();
  const [nickname, setPlayer] = useState<string | undefined>(
    location.state?.roomNickname,
  );
  const player =
    nickname ??
    (user?.username || defaultPlayer || i18next.t("MatchModal:Guest"));
  const [passwd, setPasswd] = useState(defaultPassword);
  const [serverId, setServerId] = useState(0);
  const [customAddress, setCustomAddress] = useState(() => {
    try {
      return localStorage.getItem(CUSTOM_SERVER_ADDRESS_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [addressError, setAddressError] = useState("");
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [advanced, setAdvanced] = useState<RoomCodeOptions>(
    initialRoomCodeOptions,
  );
  const [roomName, setRoomName] = useState("");
  const [fallbackName, setFallbackName] = useState(createRoomCodeFallbackName);
  const [advancedApplied, setAdvancedApplied] = useState(false);
  const navigate = useNavigate();
  const { t: i18n } = useTranslation("MatchModal");
  const isCustomServer = serverId === CUSTOM_SERVER;
  const is1103 = ENV_1103 !== -1 && serverId === ENV_1103;
  const roomCodeSupported = supportsRoomCode(serverId);
  const serverAddress = isCustomServer
    ? customAddress
    : normalizeWebSocketAddress(genServerAddress(serverId));
  const roomCodeBuild = buildRoomCode(
    advanced,
    roomName,
    fallbackName,
    forbidden.items.length,
  );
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

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_SERVER_ADDRESS_KEY, customAddress);
    } catch {
      // 浏览器禁用本地存储时，仍可填写地址并连接。
    }
  }, [customAddress]);

  const handlePlayerChange = (event: ChangeEvent<HTMLInputElement>) => {
    setPlayer(event.target.value);
  };
  const handleServerChange = (value: number) => {
    if (value === serverId) return;
    setServerId(value);
    setAddressError("");
    setAdvancedOpen(false);
    setAdvanced(initialRoomCodeOptions);
    setRoomName("");
    setFallbackName(createRoomCodeFallbackName());
    setAdvancedApplied(false);
    setPasswd(defaultPassword);
  };
  const handlePasswdChange = (event: ChangeEvent<HTMLInputElement>) => {
    setPasswd(event.target.value);
  };
  const applyRoomCode = (next: RoomCodeOptions, name = roomName) => {
    setAdvanced(next);
    setRoomName(name);
    setAdvancedApplied(true);
    setPasswd(
      buildRoomCode(next, name, fallbackName, forbidden.items.length).password,
    );
  };
  const changeRoomName = (name: string) => applyRoomCode(advanced, name);
  const toggleAdvanced = () => {
    if (!advancedOpen && !roomName.trim() && passwd.trim()) {
      const delimiter = passwd.lastIndexOf("#");
      setRoomName(
        delimiter === -1 ? passwd.trim() : passwd.slice(delimiter + 1),
      );
    }
    setAdvancedOpen((current) => !current);
  };
  const send408Hint = (conn: WebSocketStream) => {
    setTimeout(() => sendChat(conn, i18next.t("MatchModal:LegacyHint")), 1000);
  };

  const handleSubmit = async () => {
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
    setConfirmLoading(true);
    try {
      await connectSrvpro({
        source: "custom",
        player:
          player.trim() ||
          accountStore.user?.username ||
          i18next.t("MatchModal:Guest"),
        ip: address,
        passWd: passwd,
        allowRoomAI: !is1103,
        allowSpectatorSwitch: !is1103,
        customOnConnected: serverId === ENV_408 ? send408Hint : undefined,
      });
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : i18n("Match:ConnectionFailed"),
      );
    } finally {
      setConfirmLoading(false);
    }
  };

  useEffect(() => {
    // 如果开启了AI模式，直接进入房间
    if (isAiMode) {
      handleSubmit();
    }
  }, []);

  useEffect(() => {
    // 如果一切顺利的话，后端传来已加入房间的信号，这时候跳转到房间页面
    if (joined) {
      matchStore.open = false;
      navigate(`/waitroom`);
    }
  }, [joined]);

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
      title={i18n("PleaseEnterCustomRoomInformation")}
      onCancel={() => {
        disconnectSession();
        setConfirmLoading(false);
        matchStore.open = false;
      }}
      footer={
        <Button
          type="primary"
          data-testid="match-modal-join"
          onClick={handleSubmit}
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
              {
                value: ENV_408,
                label: i18n("408"),
              },
              ...(ENV_1103 === -1
                ? []
                : [
                    {
                      value: ENV_1103,
                      label: i18n("1103"),
                    },
                  ]),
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
              setCustomAddress(event.target.value);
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
              {i18n("CustomServerHint")}
            </div>
          ) : null}
        </div>
        {is1103 && (
          <p
            id="match-1103-notice"
            className={styles["environment-note"]}
            role="note"
            data-testid="match-1103-notice"
          >
            {i18n("1103Notice")}
          </p>
        )}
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
          <label htmlFor="match-password">
            {i18n(is1103 ? "1103RoomName" : "RoomPasswordOptional")}
          </label>
          <Input
            id="match-password"
            data-testid="match-modal-password"
            type="text"
            autoCorrect="off"
            placeholder={i18n(
              is1103 ? "1103RoomNamePlaceholder" : "RoomPasswordOptional",
            )}
            value={passwd}
            aria-invalid={
              (roomCodeSupported && passwd.length > ROOM_CODE_MAX_LENGTH) ||
              undefined
            }
            aria-describedby={
              roomCodeSupported && passwd.length > ROOM_CODE_MAX_LENGTH
                ? "match-password-length-error"
                : is1103
                ? "match-1103-notice"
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
