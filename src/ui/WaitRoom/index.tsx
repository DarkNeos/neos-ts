import {
  ArrowLeftOutlined,
  CheckOutlined,
  CommentOutlined,
  LoadingOutlined,
  UserOutlined,
} from "@ant-design/icons";

import { LiveCaseButton } from "@/ui/Shared/Diagnostics";
import HandType = ygopro.HandType;
import {
  sendHandResult,
  sendHsNotReady,
  sendHsReady,
  sendHsStart,
  sendHsToDuelList,
  sendHsToObserver,
  sendTpResult,
  sendUpdateDeck,
  ygopro,
} from "@/api";
import PlayerState = ygopro.StocHsPlayerChange.State;
import SelfType = ygopro.StocTypeChange.SelfType;
import classNames from "classnames";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LoaderFunction, useNavigate } from "react-router-dom";
import { useSnapshot } from "valtio";

import { useConfig } from "@/config";
import { getUIContainer, hasUIConnection } from "@/container/compat";
import { AudioActionType, changeScene } from "@/infra/audio";
import {
  accountStore,
  IDeck,
  invalidateDeckChecks,
  recordDeckUpload,
  resetUniverse,
  RoomStage,
  roomStore,
  sideStore,
  trainingStore,
} from "@/stores";
import { deckLibraryStore } from "@/stores/deckLibraryStore";
import { bindRoomControls } from "@/ui/Agent/room";
import { Alert, Avatar, Button, Space, useFeedback } from "@/ui/controls";
import { disconnectSession } from "@/ui/Match/util";
import { IconFont } from "@/ui/Shared";
import { DeckLibraryPicker } from "@/ui/Shared/DeckLibraryPicker";
import { DeckEditButton, DeckShelf } from "@/ui/Shared/DeckShelf";

import { AddAI } from "./AddAI";
import { Chat } from "./Chat";
import { waitingDeckAction, waitingDeckKey } from "./deckSync";
import styles from "./index.module.scss";
import { Mora, MoraPopover, Tp, TpPopover } from "./Popover";
import { useDeckImagePreload } from "./useDeckImagePreload";

const NeosConfig = useConfig();

export const loader: LoaderFunction = async () => {
  // 更新场景
  changeScene(AudioActionType.BGM_MENU);
  return null;
};

export function Component() {
  const { t } = useTranslation("WaitRoom");
  const navigate = useNavigate();
  return (
    <div className={styles.container}>
      {hasUIConnection() ? (
        <ActiveRoom />
      ) : (
        <section className={styles.offline}>
          <RoomHeading />
          <p>{t("Disconnected")}</p>
          <Button
            type="primary"
            icon={<ArrowLeftOutlined />}
            onClick={() => navigate("/match", { replace: true })}
          >
            {t("ReturnLobby")}
          </Button>
        </section>
      )}
    </div>
  );
}

function RoomHeading() {
  const { t } = useTranslation("WaitRoom");
  return (
    <header className={styles.header}>
      <img
        src={NeosConfig.assetsPath + "/neos-emblem.svg"}
        alt={t("Header:Brand")}
      />
      <h1>{t("RoomTitle")}</h1>
    </header>
  );
}

const ActiveRoom: React.FC = () => {
  const container = getUIContainer();
  const { t: i18n } = useTranslation("WaitRoom");
  const { t: trainingText } = useTranslation("BuildDeck");
  const { message } = useFeedback();
  const { user } = useSnapshot(accountStore);
  const [collapsed, setCollapsed] = useState(false);
  const { selectedDeck, selectedEntry, selectingId } =
    useSnapshot(deckLibraryStore);
  const room = useSnapshot(roomStore);
  const { session: training, manualSetup } = useSnapshot(trainingStore);
  const deck = (training?.deck ?? selectedDeck) as IDeck | undefined;
  const { errorMsg } = room;
  const players = room.players;
  const seat = room.localSeat;
  const me = seat === undefined ? undefined : players[seat];
  // Koishi's virtual lobby announces its navigation entries using TAG seat packets.
  const koishi = NeosConfig.servers.find((server) => server.name === "koishi");
  const onKoishi =
    koishi && container.conn.ws?.url === `wss://${koishi.ip}:${koishi.port}/`;
  const knownEntrance = room.enteredWithoutCode && onKoishi;
  const selectedKey =
    deck && seat !== undefined ? waitingDeckKey(seat, deck) : undefined;
  const menu =
    room.selfType === SelfType.OBSERVER &&
    room.isHost &&
    room.mode === 2 &&
    (knownEntrance ||
      ["房间列表", "随机对战", "人机对战", "更多"].every(
        (name, index) => players[index]?.name === name,
      ));
  const tag = room.mode === 2 && !menu;
  const modes = ["SingleMatchMode", "TournamentMode", "TagMode"];
  const confirmedMode = !menu && room.mode !== null && modes[room.mode];
  const expectedSeats = menu
    ? 2
    : Math.max(
        room.mode === 2 ? 4 : 2,
        players.reduce((n, player, i) => (player ? i + 1 : n), 0),
      );
  const seats = Array.from({ length: expectedSeats }, (_, index) => index);
  if (seat !== undefined && seat > 0) {
    seats.splice(seat, 1);
    seats.unshift(seat);
  }
  const confirmedReady =
    !menu &&
    seat !== undefined &&
    !!me &&
    seats.every((index) => players[index]?.state === PlayerState.READY);
  const navigate = useNavigate();

  useDeckImagePreload(
    room.joined &&
      me &&
      !menu &&
      !training &&
      !selectingId &&
      room.stage !== RoomStage.DUEL_START
      ? deck
      : undefined,
    seat,
  );

  const updateDeck = (deck: IDeck) => {
    if (!sendUpdateDeck(container.conn, deck)) return false;
    if (seat !== undefined) {
      const player = roomStore.players[seat];
      // Koishi also checks passive UPDATE_DECK followed by HS_NOT_READY.
      if (player)
        recordDeckUpload(player, waitingDeckKey(seat, deck), !!onKoishi);
    }
    // 设置side里面的卡组
    sideStore.setSideDeck(deck);
    return true;
  };

  // A ready seat must not start with the old deck while its owner is editing.
  const onBeforeDeckEdit = () => {
    const editingSeat = roomStore.localSeat;
    if (
      roomStore.stage === RoomStage.WAITING &&
      editingSeat !== undefined &&
      roomStore.players[editingSeat]?.state === PlayerState.READY
    )
      sendHsNotReady(container.conn);
  };

  const ready = () => {
    if (!deck) {
      message.error(i18n("SelectDeck"));
      return false;
    }
    if (!updateDeck(deck)) return false;
    // The room may already have accepted the deck as an implicit Ready.
    if (!sendHsReady(container.conn)) return "partial";
    const checks =
      seat === undefined ? undefined : roomStore.players[seat]?.deckChecks;
    if (checks) checks.attempts++;
    return true;
  };
  const onReady = () => {
    if (
      deckLibraryStore.selectingId ||
      !me ||
      roomStore.stage !== RoomStage.WAITING
    )
      return;
    if (me.state === PlayerState.NO_READY) ready();
    else sendHsNotReady(container.conn);
  };
  const start = () => sendHsStart(container.conn);
  const chooseHand = (mora: "rock" | "paper" | "scissors") => {
    if (
      roomStore.stage !== RoomStage.HAND_SELECTING ||
      !sendHandResult(container.conn, mora)
    )
      return false;
    roomStore.stage = RoomStage.HAND_SELECTED;
    return true;
  };
  const chooseTurn = (first: boolean) => {
    if (
      roomStore.stage !== RoomStage.TP_SELECTING ||
      !sendTpResult(container.conn, first)
    )
      return false;
    roomStore.stage = RoomStage.TP_SELECTED;
    return true;
  };

  useEffect(() => {
    if (
      training ||
      !deck ||
      !selectedKey ||
      seat === undefined ||
      !me ||
      room.stage !== RoomStage.WAITING
    )
      return;
    // A switch supersedes old feedback even if the next upload cannot be sent.
    // Keep the successful upload key for synchronization with the server.
    const player = roomStore.players[seat];
    if (player && player.uploadedDeckKey !== selectedKey)
      invalidateDeckChecks(player);
    // Manual takeover permits switching decks, but upload alone may start a duel.
    if (room.deferDeckUpload) return;
    const action = waitingDeckAction({
      uploaded: me.uploadedDeckKey,
      current: selectedKey,
      ready: me.state === PlayerState.READY,
      notReady: me.state === PlayerState.NO_READY,
    });
    if (action === "cancel-ready") {
      sendHsNotReady(container.conn);
      return;
    }
    // Some servers implicitly ready the seat on UPDATE_DECK. A passive library
    // sync must leave it unready, including after an explicit cancellation.
    if (action === "upload" && updateDeck(deck)) sendHsNotReady(container.conn);
  }, [
    deck,
    selectedKey,
    seat,
    room.stage,
    room.deferDeckUpload,
    me?.state,
    me?.uploadedDeckKey,
    training,
  ]);
  useEffect(() =>
    bindRoomControls({
      container,
      deck,
      canStart: confirmedReady,
      ready,
      start,
      chooseHand,
      chooseTurn,
    }),
  );
  useEffect(() => {
    if (room.stage === RoomStage.DUEL_START) {
      // 决斗开始，跳转决斗页面
      // 训练替换等待页记录，避免浏览器后退进入已经开始的房间。
      navigate("/duel", { replace: !!trainingStore.session });
      // TODO: 重置房间状态(也可能是在这个页面的loader之中重置，就看是进房间重置还是离开时重置，可能需要考虑意外离开的情况)
    }
  }, [room.stage]);
  useEffect(() => {
    // 出现错误
    if (errorMsg !== undefined && errorMsg !== "") {
      message.error(errorMsg);
      roomStore.errorMsg = undefined;
    }
  }, [errorMsg]);

  return (
    <div className={styles.sheet}>
      <div className={styles.mast}>
        <RoomHeading />
        <SideButtons
          collapsed={collapsed}
          switchCollapse={() => setCollapsed(!collapsed)}
        />
      </div>
      <div className={classNames(styles.layout, collapsed && styles.collapsed)}>
        <section className={styles.board}>
          <h2>
            {i18n("Duelists")}
            {confirmedMode &&
              ` · ${i18n("CustomRoomContent:" + confirmedMode)}`}
          </h2>
          <div className={styles.roster} aria-live="polite">
            {seats.map((index) => {
              const own = menu ? index === 0 : index === seat;
              const player = menu ? undefined : players[index];
              const name =
                player?.name ||
                (own ? room.localPlayerName || user?.username : "");
              const ready = player?.state === PlayerState.READY;
              let label = own
                ? i18n("Self")
                : i18n("Seat", { number: index + 1 });
              if (tag) {
                label = i18n("TeamSeat", {
                  team: index < 2 ? "A" : "B",
                  number: (index % 2) + 1,
                });
                if (seat !== undefined) {
                  const teammate = Math.floor(index / 2) === room.localTeam;
                  label +=
                    " · " +
                    i18n(own ? "Self" : teammate ? "Teammate" : "Opponent");
                }
              } else if (
                !own &&
                ((seat !== undefined && seats.length === 2) || menu)
              ) {
                label = i18n("Opponent");
              }
              return (
                <PlayerZone
                  key={index}
                  own={own}
                  name={name}
                  ready={ready}
                  avatar={own ? user?.avatar_url : undefined}
                  label={label}
                  state={
                    name && !menu
                      ? i18n(ready ? "Ready" : "NotReady")
                      : undefined
                  }
                  emptyLabel={i18n("EmptySeat")}
                >
                  {own &&
                    player &&
                    room.stage === RoomStage.WAITING &&
                    (training && !manualSetup ? (
                      <LoadingOutlined
                        aria-label={i18n("SystemSettings:Loading")}
                      />
                    ) : (
                      <Button
                        data-testid="waitroom-ready-toggle"
                        data-player-ready={ready}
                        disabled={!!selectingId}
                        onClick={onReady}
                      >
                        {i18n(ready ? "CancelReady" : "DuelReady")}
                      </Button>
                    ))}
                  {player &&
                    (!tag || index % 2 === 0) &&
                    room.stage !== RoomStage.WAITING && (
                      <MoraAvatar
                        mora={moraByHand[player.moraResult ?? HandType.UNKNOWN]}
                      />
                    )}
                </PlayerZone>
              );
            })}
          </div>
          {room.stage === RoomStage.WAITING &&
            (me?.deckError || me?.unassignedDeckError) &&
            me.uploadedDeckKey === selectedKey && (
              <Alert
                type={me.deckError ? "error" : "warning"}
                message={
                  me.deckError ??
                  i18n("LastDeckCheck", { reason: me.unassignedDeckError })
                }
                description={i18n("RetryDeck")}
              />
            )}
          {!menu &&
            !training &&
            seat !== undefined &&
            me &&
            selectedEntry?.deck && (
              <DeckShelf
                entry={{ id: selectedEntry.id, deck: selectedEntry.deck }}
                returnTo="/waitroom"
                onOpen={onBeforeDeckEdit}
                editable={room.stage === RoomStage.WAITING}
              />
            )}
          <div className={styles.controls}>
            {menu ? (
              <div className={styles.menuHint}>
                <span>{i18n("ServerMenuHint")}</span>
                <Button
                  onClick={() => {
                    navigate("/match", {
                      state: {
                        openCustomRoom: true,
                        roomNickname: roomStore.localPlayerName,
                      },
                    });
                  }}
                >
                  {i18n("ChooseRoom")}
                </Button>
              </div>
            ) : (
              <>
                {/* 保留训练摘要与返回编辑器入口，接管后显示手动准备和选择按钮。 */}
                {training ? (
                  <Space
                    direction="vertical"
                    align="center"
                    data-testid="training-waitroom"
                  >
                    <span>{training.deck.deckName}</span>
                    <span className="neos-secondary">
                      {trainingText(
                        training.first ? "TrainingFirst" : "TrainingSecond",
                      )}
                      {` · ${trainingText("TrainingHandSizeSummary", {
                        count: training.handSize,
                      })}`}
                      {training.noShuffle &&
                        ` · ${trainingText("TrainingNoShuffle")}`}
                    </span>
                  </Space>
                ) : (
                  <Controller
                    editDeckId={selectedEntry?.id}
                    onBeforeDeckEdit={onBeforeDeckEdit}
                  />
                )}
                {training ? (
                  <Space
                    direction="vertical"
                    align="center"
                    className={styles.actions}
                  >
                    {!manualSetup && (
                      <span data-testid="training-auto-start">
                        <LoadingOutlined aria-hidden />{" "}
                        {trainingText("TrainingAutoStart")}
                      </span>
                    )}
                    <Button
                      data-testid="training-return-editor"
                      onClick={() => {
                        disconnectSession();
                        resetUniverse();
                        navigate("/build", { replace: true });
                      }}
                    >
                      {trainingText("TrainingReturnToEditor")}
                    </Button>
                  </Space>
                ) : null}
                {(!training ||
                  (manualSetup && room.confirmedSingleSeat !== undefined)) && (
                  <ActionButton
                    ready={confirmedReady}
                    onStart={start}
                    onMoraSelect={chooseHand}
                    onTpSelect={(tp) => chooseTurn(tp === Tp.First)}
                  />
                )}
              </>
            )}
          </div>
        </section>
        <aside className={styles.chatPanel} hidden={collapsed}>
          <Chat />
        </aside>
      </div>
    </div>
  );
};

const moraByHand: Partial<Record<HandType, Mora>> = {
  [HandType.ROCK]: Mora.Rock,
  [HandType.SCISSORS]: Mora.Scissors,
  [HandType.PAPER]: Mora.Paper,
};

function PlayerZone({
  own,
  name,
  ready,
  avatar,
  label,
  state,
  emptyLabel,
  children,
}: React.PropsWithChildren<{
  own: boolean;
  name?: string;
  ready: boolean;
  avatar?: string;
  label: string;
  state?: string;
  emptyLabel: string;
}>) {
  return (
    <article
      data-testid={`waitroom-player-${own ? "me" : "op"}`}
      data-player-name={name || ""}
      data-player-ready={ready}
      className={classNames(
        styles.seat,
        own && styles.own,
        !name && styles.empty,
      )}
    >
      <div className={styles.seatTop}>
        <span>{label}</span>
        {state && (
          <span className={classNames(styles.state, ready && styles.ready)}>
            {ready && <CheckOutlined aria-hidden />}
            {state}
          </span>
        )}
      </div>
      <div className={styles.identity}>
        <Avatar
          aria-hidden
          shape="square"
          size={44}
          src={avatar}
          icon={!name ? <UserOutlined /> : undefined}
        >
          {Array.from(name || "")[0]}
        </Avatar>
        <strong>{name || emptyLabel}</strong>
      </div>
      {children && <div className={styles.seatAction}>{children}</div>}
    </article>
  );
}

// 展示猜拳结果的组件
const MoraAvatar: React.FC<{ mora?: Mora }> = ({ mora }) => (
  <div
    data-testid="waitroom-mora-result"
    data-hand={mora}
    style={{ marginLeft: "auto" }}
  >
    {mora ? (
      <Avatar
        style={{ marginLeft: "auto" }}
        size={48}
        icon={<IconFont type={`icon-hand-${mora}`} />}
      />
    ) : (
      <Avatar size={48} />
    )}
  </div>
);

const Controller: React.FC<{
  editDeckId?: string;
  onBeforeDeckEdit?: () => void;
}> = ({ editDeckId, onBeforeDeckEdit }) => {
  const container = getUIContainer();
  const { t: i18n } = useTranslation("WaitRoom");
  const snapRoom = useSnapshot(roomStore);
  const seat = snapRoom.localSeat;
  const seated = seat !== undefined && !!snapRoom.players[seat];
  return (
    <div className={styles.picker}>
      <DeckLibraryPicker
        testId="waitroom-deck-select"
        title={i18n("Deck")}
        style={{ width: "min(220px, 46vw)" }}
        disabled={snapRoom.stage !== RoomStage.WAITING || !seated}
      />
      {snapRoom.stage === RoomStage.WAITING && seated && (
        <DeckEditButton
          deckId={editDeckId}
          returnTo="/waitroom"
          onOpen={onBeforeDeckEdit}
        />
      )}
      {snapRoom.allowSpectatorSwitch && (
        <Button
          disabled={
            snapRoom.stage !== RoomStage.WAITING ||
            snapRoom.selfType === SelfType.UNKNOWN
          }
          icon={<IconFont type="icon-record" size={18} />}
          onClick={() => {
            if (snapRoom.selfType !== SelfType.OBSERVER) {
              sendHsToObserver(container.conn);
            } else {
              sendHsToDuelList(container.conn);
            }
          }}
        >
          {snapRoom.selfType === SelfType.OBSERVER
            ? i18n("JoinDuelist")
            : i18n("JoinSpectator")}
          {!!snapRoom.observerCount && (
            <Avatar size="small" style={{ marginLeft: 8 }}>
              {snapRoom.observerCount}
            </Avatar>
          )}
        </Button>
      )}
      {snapRoom.canAddAI && <AddAI />}
    </div>
  );
};

const SideButtons: React.FC<{
  switchCollapse: () => void;
  collapsed: boolean;
}> = ({ switchCollapse, collapsed }) => {
  const navigate = useNavigate();
  const { t: i18n } = useTranslation("WaitRoom");
  return (
    <div className={styles.utilities}>
      <LiveCaseButton />
      <Button
        icon={<CommentOutlined />}
        aria-expanded={!collapsed}
        onClick={switchCollapse}
      >
        {i18n("Chat")}
      </Button>
      <Button
        icon={<ArrowLeftOutlined />}
        onClick={() => {
          const destination = trainingStore.session ? "/build" : "/match";
          disconnectSession();
          resetUniverse();
          navigate(destination, { replace: destination === "/build" });
        }}
      >
        {i18n("LeaveRoom")}
      </Button>
    </div>
  );
};

const ActionButton: React.FC<{
  ready: boolean;
  onStart: () => void;
  onMoraSelect: (mora: Mora) => void;
  onTpSelect: (tp: Tp) => void;
}> = ({ ready, onStart, onMoraSelect, onTpSelect }) => {
  const room = useSnapshot(roomStore);
  const { stage, isHost } = room;
  const { t: i18n } = useTranslation("WaitRoom");
  const anchor = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    // Ready controls become taller hand icons. A guest may also be reading chat.
    if (
      stage === RoomStage.HAND_SELECTING ||
      stage === RoomStage.TP_SELECTING
    ) {
      anchor.current?.scrollIntoView({ block: "nearest" });
    }
  }, [stage]);
  const startDisabled = stage !== RoomStage.WAITING || !isHost || !ready;
  return (
    <MoraPopover onSelect={onMoraSelect}>
      <TpPopover onSelect={onTpSelect}>
        <span ref={anchor} className={styles.startAnchor}>
          <Button
            type="primary"
            data-testid="waitroom-start"
            data-room-stage={stage}
            data-room-is-host={isHost}
            aria-disabled={startDisabled}
            className={styles.actions}
            disabled={startDisabled}
            onClick={onStart}
          >
            {stage === RoomStage.WAITING ? (
              <>
                <IconFont type="icon-play" size={12} />
                <span>{i18n("StartGame")}</span>
              </>
            ) : stage === RoomStage.HAND_SELECTING ? (
              <>
                <IconFont type="icon-mora" size={20} />
                <span>{i18n("PlsRockPaperScissors")}</span>
              </>
            ) : stage === RoomStage.HAND_SELECTED ? (
              <>
                <LoadingOutlined aria-hidden />
                <span>{i18n("WaitOpponentPlayRockPaperScissors")}</span>
              </>
            ) : stage === RoomStage.TP_SELECTING ? (
              <>
                <IconFont type="icon-one" size={18} />
                <span>{i18n("PlsChooseWhoGoesFirst")}</span>
              </>
            ) : stage === RoomStage.TP_SELECTED ? (
              <>
                <LoadingOutlined aria-hidden />
                <span>{i18n("WaitingForGameToStart")}</span>
              </>
            ) : (
              <>
                <LoadingOutlined aria-hidden />
                <span>{i18n("WaitingForGameToStart")}</span>
              </>
            )}
          </Button>
        </span>
      </TpPopover>
    </MoraPopover>
  );
};
