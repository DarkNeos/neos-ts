import {
  ApartmentOutlined,
  ArrowRightOutlined,
  CoffeeOutlined,
  ControlOutlined,
  EyeOutlined,
  LoadingOutlined,
  PlaySquareOutlined,
  RobotOutlined,
  SkinOutlined,
  TrophyOutlined,
} from "@ant-design/icons";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  LoaderFunction,
  useLocation,
  useMatch,
  useNavigate,
} from "react-router-dom";
import { useSnapshot } from "valtio";

import {
  getCreateRoomPasswd,
  getJoinRoomPasswd,
  getPrivateRoomID,
  getUserU16Secret,
  match,
  type Options,
} from "@/api";
import { useConfig } from "@/config";
import { type AIBot, getAIPassword } from "@/config/aiBots";
import { AudioActionType, changeScene } from "@/infra/audio";
import { supportsAgent } from "@/service/duel/agent/bridge";
import { classicServers, isClassicServer } from "@/service/room/roomCode";
import { accountStore, initStore, resetUniverse, roomStore } from "@/stores";
import { sleeveUrl } from "@/stores/appearanceStore";
import { connectionStore } from "@/stores/connectionStore";
import { deckLibraryStore } from "@/stores/deckLibraryStore";
import { LobbyDecoration } from "@/themes";
import { stopOpponent } from "@/ui/Agent/opponent";
import { Button, useFeedback } from "@/ui/controls";
import { duelRouteState } from "@/ui/Duel/route";
import { DeckLibraryPicker } from "@/ui/Shared/DeckLibraryPicker";
import { DeckEditButton, DeckShelf } from "@/ui/Shared/DeckShelf";
import { LobbyDialog } from "@/ui/Shared/LobbyDialog";
import { SaveReplayButton } from "@/ui/Shared/SaveReplayButton";
import { useRequireLogin } from "@/ui/Shared/useRequireLogin";

import { Appearance } from "./Appearance";
import hourglass from "./classic/hourglass.svg";
import classicStyles from "./classic/index.module.scss";
import { CustomRoomContent } from "./CustomRoomContent";
import { HarnessInvite } from "./HarnessInvite";
import styles from "./index.module.scss";
import {
  createRoomDraft,
  MatchModal,
  type RoomDraft,
  useCustomRoomDraft,
} from "./MatchModal";
import { MatchTour } from "./MatchTour";
import { ReplayModal, replayOpen } from "./ReplayModal";
import { SinglePlayerContent } from "./SinglePlayerContent";
import { connectSrvpro, disconnectSession } from "./util";
import { WatchContent } from "./WatchContent";

const { assetsPath, servers: serverList } = useConfig();

const classicArtwork = {
  "408": sleeveUrl("1070059"), // Dark Magician
  "1103": sleeveUrl("1070095"), // Stardust Dragon
};

export const loader: LoaderFunction = () => {
  // 在加载这个页面之前先重置一些store，清掉上局游戏遗留的数据
  disconnectSession();
  resetUniverse();
  // 更新当前场景
  changeScene(AudioActionType.BGM_MENU);
  return null;
};

export const Component: React.FC = () => {
  const { message } = useFeedback();
  const requireLogin = useRequireLogin();
  const { selectedEntry } = useSnapshot(deckLibraryStore);
  const { joined, pairLocked } = useSnapshot(roomStore);
  const { ready, loading } = useSnapshot(initStore);
  const { phase: connectionPhase } = useSnapshot(connectionStore);
  useEffect(() => {
    if (["idle", "error", "disconnected"].includes(connectionPhase)) {
      setSingleLoading(false);
      setAthleticMatchLoading(false);
      setEntertainMatchLoading(false);
    }
  }, [connectionPhase]);
  const [singleLoading, setSingleLoading] = useState<
    "koishi" | "pre-release" | false
  >(false);
  const [harness, setHarness] = useState(false);
  const [singleOpen, setSingleOpen] = useState(false);
  const [selectedAI, setSelectedAI] = useState<AIBot>();
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [athleticMatchLoading, setAthleticMatchLoading] = useState(false); // 竞技匹配的loading状态
  const [entertainMatchLoading, setEntertainMatchLoading] = useState(false); // 娱乐匹配的loading状态

  // 自定义房间
  const navigate = useNavigate();
  const { state, pathname, search, hash } = useLocation();
  const inLobby = useMatch("/match/*") !== null;
  const [customDraft, setCustomDraft] = useCustomRoomDraft(state?.roomNickname);
  // Only the dedicated picker uses a temporary draft.
  const [roomDialog, setRoomDialog] = useState<
    "classic" | "custom" | RoomDraft | null
  >(state?.openCustomRoom ? "custom" : null);
  const temporaryDraft = typeof roomDialog === "object" ? roomDialog : null;
  // The picker and the room form share one return target. Restoring it
  // between the dialogs would steal focus from the newly opened form.
  const classicTrigger = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    if (roomDialog !== null) return;
    classicTrigger.current?.focus({ preventScroll: true });
    classicTrigger.current = null;
  }, [roomDialog]);

  // Only the first selection or dismissal counts, even during the exit animation.
  const finishPicker = (next: RoomDraft | null) => {
    setRoomDialog((current) => (current === "classic" ? next : current));
  };
  const closeRoom = () => {
    if (
      roomDialog === "custom" &&
      isClassicServer(serverList[customDraft.serverId]?.name)
    ) {
      setCustomDraft(
        createRoomDraft(0, customDraft.nickname, customDraft.customAddress),
      );
    }
    setRoomDialog(null);
  };

  useEffect(() => {
    if (!inLobby || !state?.openCustomRoom) return;
    // Consume the waiting-room shortcut once, keeping the nickname.
    const { openCustomRoom: _open, ...rest } = state;
    navigate({ pathname, search, hash }, { replace: true, state: rest });
  }, [inLobby, state, pathname, search, hash, navigate]);

  const [mcDialog, setMcDialog] = useState<"private" | "watch" | null>(null);
  const [mcBusy, setMcBusy] = useState(false);
  const [watchID, setWatchID] = useState<string>();
  const mcRequest = useRef(0);
  useEffect(
    () => () => {
      mcRequest.current++;
    },
    [],
  );
  const { t: i18n } = useTranslation("Match");
  const { t: privateI18n } = useTranslation("CustomRoomContent");
  const { t: roomI18n } = useTranslation("MatchModal");

  // 服务器一旦分配房间就开始等待入场，必须先完成资源初始化。
  const { notice } = useSnapshot(duelRouteState);
  const queueStatus = !ready
    ? i18n(loading ? "PreparingDuel" : "ReloadResources")
    : notice
    ? i18n(notice)
    : undefined;
  const onMatch = async (arena: "athletic" | "entertain") => {
    const user = requireLogin("Matchmaking");
    if (!user) return;

    try {
      arena === "athletic"
        ? setAthleticMatchLoading(true)
        : setEntertainMatchLoading(true);

      // 每次匹配前都要重新获取 u16Secret，因为它会按时间轮换
      const u16Secret = await getUserU16Secret(user.token);
      if (duelRouteState.notice) throw new Error(i18n(duelRouteState.notice));
      const matchInfo = await match(user.username, u16Secret, arena);

      if (matchInfo) {
        await connectSrvpro({
          source: arena,
          ip: matchInfo.address + ":" + (matchInfo.port + 1), // 分配给Neos的Websocket端口是TCP端口+1
          player: user.username,
          passWd: matchInfo.password,
        });
      } else {
        message.error(i18n("MatchFailed"));
        arena === "athletic"
          ? setAthleticMatchLoading(false)
          : setEntertainMatchLoading(false);
      }
    } catch (error) {
      const errorMsg =
        error instanceof Error ? error.message : i18n("UnknownError");
      message.error(errorMsg);
      arena === "athletic"
        ? setAthleticMatchLoading(false)
        : setEntertainMatchLoading(false);
    }
  };

  // 竞技匹配
  const onCompetitiveMatch = async () => await onMatch("athletic");

  // 娱乐匹配
  const onEntertainMatch = async () => await onMatch("entertain");

  const openMC = (dialog: "private" | "watch") => {
    if (!accountStore.user) return message.error(i18n("SignInFirst"));
    setWatchID(undefined);
    setMcDialog(dialog);
  };

  const closeMC = () => {
    mcRequest.current++;
    if (mcBusy) disconnectSession();
    setMcBusy(false);
    setMcDialog(null);
  };

  const connectMC = async (
    mode: "watch" | "private",
    encode: (secret: number) => string,
  ) => {
    const user = accountStore.user;
    if (!user || mcBusy) return;
    const request = ++mcRequest.current;
    setMcBusy(true);
    try {
      const serverName = mode === "watch" ? "mycard-athletic" : "mycard-custom";
      const server = serverList.find((item) => item.name === serverName);
      if (!server) throw new Error(i18n("ServerMissing"));
      const secret = await getUserU16Secret(user.token);
      if (request !== mcRequest.current || accountStore.user?.id !== user.id)
        return;
      await connectSrvpro({
        source: mode,
        ip: server.ip + ":" + server.port,
        player: user.username,
        passWd: encode(secret),
        rematch:
          mode === "private"
            ? { kind: "private", accountId: user.id, encode }
            : undefined,
        spectate: mode === "watch",
      });
    } catch (error) {
      if (request === mcRequest.current)
        message.error(
          error instanceof Error ? error.message : i18n("ConnectionFailed"),
        );
    } finally {
      if (request === mcRequest.current) setMcBusy(false);
    }
  };
  const createPrivateRoom = (options: Options) => {
    const code = String(getPrivateRoomID(accountStore.user?.external_id ?? 0));
    return connectMC("private", (secret) =>
      getCreateRoomPasswd(options, code, secret, true),
    );
  };

  // 单人模式
  const onAIMatch = async (serverName: "koishi" | "pre-release") => {
    if (singleLoading) return;
    setSingleLoading(serverName);

    // 初始化，然后等待后端通知成功加入房间后跳转页面
    try {
      const server = serverList.find((server) => server.name === serverName);
      if (!server) throw new Error(i18n("CheckServerConfiguration"));
      await connectSrvpro({
        ip: `${server.ip}:${server.port}`,
        player: accountStore.user?.username ?? roomI18n("Guest"),
        source: "ai",
        passWd: getAIPassword(selectedAI),
        singlePlayer: true,
      });
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : i18n("ConnectionFailed"),
      );
    } finally {
      setSingleLoading(false);
    }
  };

  useEffect(() => {
    if (inLobby && joined && !pairLocked) {
      setSingleLoading(false);
      setSingleOpen(false);
      setAthleticMatchLoading(false);
      setEntertainMatchLoading(false);
      setMcDialog(null);
      // Retire the draft before the lazy route loads, without refocusing the lobby.
      classicTrigger.current = null;
      closeRoom();
      navigate(`/waitroom`);
    }
  }, [inLobby, joined, pairLocked]);

  return (
    <>
      <div className={styles.container} data-tour-viewport>
        <div className={styles.wrap}>
          <header className={styles.header}>
            <div className={styles.heading}>
              <h1>
                {i18n("LobbyTitle")}
                <img src={`${assetsPath}/neos-logo.svg`} alt="" />
              </h1>
              <LobbyDecoration slot="match" />
              <MatchTour ready={inLobby && ready} />
            </div>
            <div className={styles.deckTools}>
              <DeckLibraryPicker
                testId="match-deck-select"
                onGuestCloud={() => requireLogin("Cloud")}
                title={i18n("Deck")}
                style={{ width: "clamp(140px, 17vw, 240px)" }}
              />
              <DeckEditButton deckId={selectedEntry?.id} />
              <SaveReplayButton previous />
            </div>
          </header>
          <div className={styles.queues}>
            <Mode
              testId="match-mode-competitive"
              title={i18n("MCCompetitiveMatchmakingTitle")}
              desc={queueStatus ?? i18n("MCCompetitiveMatchmakingDesc")}
              disabled={queueStatus !== undefined}
              icon={
                loading || athleticMatchLoading ? (
                  <LoadingOutlined />
                ) : (
                  <TrophyOutlined />
                )
              }
              art="duel-arena.webp"
              onClick={onCompetitiveMatch}
            />
            <Mode
              testId="match-mode-casual"
              title={i18n("MCCasualMatchmakingTitle")}
              desc={queueStatus ?? i18n("MCCasualMatchmakingDesc")}
              disabled={queueStatus !== undefined}
              icon={
                loading || entertainMatchLoading ? (
                  <LoadingOutlined />
                ) : (
                  <CoffeeOutlined />
                )
              }
              art="duel-academy.webp"
              onClick={onEntertainMatch}
            />
          </div>
          <div className={styles.tools}>
            <Mode
              title={i18n("MCCustomRoomTitle")}
              desc={i18n("MCCustomRoomDesc")}
              icon={<ApartmentOutlined />}
              testId="match-mode-mc-custom-room"
              onClick={() => openMC("private")}
            />
            <Mode
              title={i18n("MCSpectatorListTitle")}
              desc={i18n("MCSpectatorListDesc")}
              icon={
                mcBusy && mcDialog === "watch" ? (
                  <LoadingOutlined />
                ) : (
                  <EyeOutlined />
                )
              }
              testId="match-mode-watch"
              onClick={() => openMC("watch")}
            />
            <Mode
              title={i18n("CustomRoomTitle")}
              desc={i18n("CustomRoomDesc")}
              icon={<ControlOutlined />}
              testId="match-mode-custom-room"
              onClick={() => setRoomDialog("custom")}
            />
            <Mode
              title={i18n("ClassicServers")}
              desc={i18n("ClassicServersDesc")}
              classic
              icon={<img src={hourglass} alt="" />}
              testId="match-mode-classic"
              onClick={(event) => {
                classicTrigger.current = event.currentTarget;
                setRoomDialog("classic");
              }}
            />
            <Mode
              title={i18n("SinglePlayerModeTitle")}
              desc={i18n("SinglePlayerModeDesc")}
              icon={singleLoading ? <LoadingOutlined /> : <RobotOutlined />}
              testId="match-mode-single-player"
              onClick={() => {
                setHarness(false);
                setSingleOpen(true);
              }}
            />
            <Mode
              title={i18n("ReplayTitle")}
              desc={i18n("ReplayDesc")}
              icon={<PlaySquareOutlined />}
              testId="match-mode-replay"
              onClick={replayOpen}
            />
            <Mode
              title={i18n("AppearanceTitle")}
              desc={i18n("AppearanceDesc")}
              icon={<SkinOutlined />}
              testId="match-mode-appearance"
              onClick={() => setAppearanceOpen(true)}
            />
          </div>
          {selectedEntry && selectedEntry.deck ? (
            <DeckShelf
              entry={{ id: selectedEntry.id, deck: selectedEntry.deck }}
            />
          ) : null}
        </div>
      </div>
      <LobbyDialog
        open={mcDialog === "private"}
        destroyOnClose
        width={640}
        title={privateI18n("CreateJoinPrivateRoom")}
        onCancel={closeMC}
        footer={null}
      >
        <CustomRoomContent
          busy={mcBusy}
          onCreateRoom={createPrivateRoom}
          onJoinRoom={(code) =>
            connectMC("private", (secret) =>
              getJoinRoomPasswd(String(Number(code)), secret, true),
            )
          }
        />
      </LobbyDialog>
      <LobbyDialog
        open={mcDialog === "watch"}
        destroyOnClose
        width={720}
        title={i18n("MCSpectatorListTitle")}
        onCancel={closeMC}
        footer={
          <Button
            type="primary"
            disabled={!watchID}
            loading={mcBusy}
            onClick={() => {
              if (watchID)
                void connectMC("watch", (secret) =>
                  getJoinRoomPasswd(watchID, secret),
                );
            }}
          >
            {i18n("EnterSpectatorMode")}
          </Button>
        }
      >
        <WatchContent selected={watchID} onSelect={setWatchID} />
      </LobbyDialog>
      <LobbyDialog
        open={singleOpen}
        title={i18n("SinglePlayerModeTitle")}
        width={640}
        centered
        onCancel={() => {
          stopOpponent();
          disconnectSession();
          setSingleLoading(false);
          setSingleOpen(false);
        }}
        footer={
          harness ? null : (
            <div className={styles.serverActions}>
              <Button
                data-testid="single-player-server"
                type="primary"
                data-server="koishi"
                block
                size="large"
                disabled={!!singleLoading}
                loading={singleLoading === "koishi"}
                onClick={() => onAIMatch("koishi")}
              >
                {roomI18n("KoishiServer")} (7210)
              </Button>
              <Button
                data-testid="single-player-server"
                data-server="pre-release"
                block
                size="large"
                disabled={!!singleLoading}
                loading={singleLoading === "pre-release"}
                onClick={() => onAIMatch("pre-release")}
              >
                {roomI18n("UltraPreemptiveServer")}
              </Button>
            </div>
          )
        }
      >
        {supportsAgent() && (
          <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
            <Button
              type={!harness ? "primary" : "default"}
              aria-pressed={!harness}
              onClick={() => {
                stopOpponent();
                setHarness(false);
              }}
            >
              {i18n("ServerBot")}
            </Button>
            <Button
              data-testid="harness-mode"
              aria-pressed={harness}
              type={harness ? "primary" : "default"}
              disabled={!!singleLoading}
              onClick={() => setHarness(true)}
            >
              {i18n("Harness")}
            </Button>
          </div>
        )}
        {harness ? (
          <HarnessInvite />
        ) : (
          <SinglePlayerContent
            selected={selectedAI}
            disabled={!!singleLoading}
            onChange={setSelectedAI}
          />
        )}
      </LobbyDialog>
      <LobbyDialog
        open={inLobby && roomDialog === "classic"}
        title={i18n("ClassicServers")}
        width={546}
        className={classicStyles.dialog}
        showEmblem={false}
        footer={null}
        focusTriggerAfterClose={false}
        onCancel={() => finishPicker(null)}
      >
        <div className={classicStyles.choices}>
          {classicServers.map((name) => {
            const id = serverList.findIndex((server) => server.name === name);
            return (
              <button
                key={name}
                type="button"
                data-era={name}
                data-testid={`classic-${name}`}
                disabled={id === -1}
                onClick={() => {
                  const draft = createRoomDraft(
                    id,
                    state?.roomNickname,
                    customDraft.customAddress,
                  );
                  finishPicker(draft);
                }}
              >
                <strong>
                  {i18n(`Classic${name}`)}
                  <ArrowRightOutlined aria-hidden="true" />
                </strong>
                <span className={classicStyles.art} aria-hidden="true">
                  <img src={classicArtwork[name]} alt="" draggable={false} />
                </span>
                <span className={classicStyles.rules}>
                  {i18n(`Restrictions${name}`)}
                </span>
              </button>
            );
          })}
        </div>
      </LobbyDialog>
      <MatchModal
        open={
          inLobby &&
          !joined &&
          (roomDialog === "custom" || temporaryDraft !== null)
        }
        temporary={temporaryDraft !== null}
        draft={temporaryDraft ?? customDraft}
        onChange={temporaryDraft ? setRoomDialog : setCustomDraft}
        onClose={closeRoom}
      />
      <ReplayModal />
      <Appearance
        open={appearanceOpen}
        onClose={() => setAppearanceOpen(false)}
      />
    </>
  );
};
Component.displayName = "Match";

interface ModeProps {
  title: string;
  desc: string;
  icon: React.ReactNode;
  onClick: React.MouseEventHandler<HTMLButtonElement>;
  testId?: string;
  art?: string;
  classic?: boolean;
  disabled?: boolean;
}

const Mode = ({
  title,
  desc,
  icon,
  onClick,
  testId,
  art,
  classic,
  disabled,
}: ModeProps) => (
  <button
    type="button"
    className={styles.mode}
    data-classic={classic}
    aria-description={desc}
    title={disabled ? desc : undefined}
    disabled={disabled}
    data-testid={testId}
    onClick={onClick}
  >
    {art && (
      <img className={styles.field} src={`${assetsPath}/${art}`} alt="" />
    )}
    <span className={styles.icon} aria-hidden="true">
      {icon}
    </span>
    <span className={styles.title}>{title}</span>
    <ArrowRightOutlined className={styles.arrow} aria-hidden="true" />
  </button>
);
