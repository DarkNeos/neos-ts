import {
  CloseCircleFilled,
  FastForwardOutlined,
  FileSearchOutlined,
  MessageFilled,
  PauseCircleFilled,
  PlayCircleFilled,
  QuestionCircleOutlined,
  ReloadOutlined,
  StepBackwardFilled,
  StepForwardFilled,
  SwapOutlined,
} from "@ant-design/icons";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useSnapshot } from "valtio";

import { sendSurrender, ygopro } from "@/api";
import { getUIContainer } from "@/container/compat";
import { allowsAgent } from "@/container/sessionSource";
import { agentStatus, stopAgent } from "@/service/duel/agent/bridge";
import {
  ChainSetting,
  DEFAULT_REPLAY_ADVANCE_MASK,
  matStore,
  replayStore,
  roomStore,
  trainingStore,
} from "@/stores";
import {
  Button,
  Dropdown,
  type DropdownProps,
  type MenuProps,
  Select,
  Tooltip,
  useFeedback,
} from "@/ui/controls";
import i18next from "@/ui/I18N/resources";
import { disconnectSession } from "@/ui/Match/util";
import { IconFont } from "@/ui/Shared";
import { LiveCaseButton } from "@/ui/Shared/Diagnostics";
import { openReplayDecks, ReplayDecks } from "@/ui/Shared/ReplayDecks";
import { TrainingExitButton } from "@/ui/Training/ExitButton";
import { startTraining } from "@/ui/Training/util";

import { displayActionHistory } from "../../Message";
import { AgentMascot } from "../AgentMascot";
import { openChatBox } from "../ChatBox";
import { allChain, availableChain, ignoreChain, smartChain } from "../labels";
import { PhaseControl } from "../PhaseControl";
import styles from "./index.module.scss";

const REPLAY_ADVANCE_EVENT = "neos:replay-advance";

interface ReplayAdvanceEventDetail {
  advanceMask?: number;
}

export const FieldControls = () => {
  const { chainSetting } = useSnapshot(matStore);
  const chainSettingTexts = [
    [ChainSetting.CHAIN_ALL, allChain],
    [ChainSetting.CHAIN_IGNORE, ignoreChain],
    [ChainSetting.CHAIN_SMART, smartChain],
    [ChainSetting.CHAIN_AVAILABLE, availableChain],
  ] as const;
  const chainSettingTestIds = {
    [ChainSetting.CHAIN_ALL]: "all",
    [ChainSetting.CHAIN_IGNORE]: "ignore",
    [ChainSetting.CHAIN_SMART]: "smart",
    [ChainSetting.CHAIN_AVAILABLE]: "available",
  };
  const chainSettingItems: MenuProps["items"] = chainSettingTexts.map(
    ([key, text]) => ({
      label: text,
      icon: <ChainIcon chainSetting={key} />,
      key,
      "data-testid": `duel-chain-setting-${chainSettingTestIds[key]}`,
      "data-chain-setting": chainSettingTestIds[key],
      onClick: () => {
        matStore.chainSetting = key;
      },
    }),
  );
  return (
    <>
      <PhaseControl />
      <div className={styles["chain-control"]}>
        <DropdownWithTitle
          menu={{
            items: chainSettingItems,
          }}
        >
          <Button
            className={styles["chain-button"]}
            aria-label={
              chainSettingTexts.find(([key]) => key === chainSetting)?.[1]
            }
            title={chainSettingTexts.find(([key]) => key === chainSetting)?.[1]}
            data-testid="duel-chain-setting"
            data-chain-setting={chainSettingTestIds[chainSetting]}
            icon={<ChainIcon chainSetting={chainSetting} />}
            type="text"
          ></Button>
        </DropdownWithTitle>
      </div>
    </>
  );
};

export const Menu = () => {
  const toolbarRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let frame = 0;
    const rail = toolbarRef.current?.parentElement;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const top = toolbarRef.current?.getBoundingClientRect().top;
        if (top === undefined) return;
        const style = document.documentElement.style;
        style.setProperty("--duel-toolbar-top", `${top}px`);
        // In portrait the rail wraps both the toolbar and any field confirmation.
        const bounds = rail?.getBoundingClientRect();
        const controlsTop = `${bounds?.height ? bounds.top : top}px`;
        style.setProperty("--duel-controls-top", controlsTop);
      });
    };
    const observer = new ResizeObserver(update);
    if (toolbarRef.current) observer.observe(toolbarRef.current);
    if (rail) observer.observe(rail);
    const root = document.getElementById("root");
    if (root) observer.observe(root);
    window.addEventListener("resize", update);
    window.visualViewport?.addEventListener("resize", update);
    update();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("resize", update);
      document.documentElement.style.removeProperty("--duel-toolbar-top");
      document.documentElement.style.removeProperty("--duel-controls-top");
    };
  }, []);
  const container = getUIContainer();
  const { t: i18n } = useTranslation("Menu");
  const { t: trainingText } = useTranslation("BuildDeck");
  const { message } = useFeedback();
  const navigate = useNavigate();
  const { selfType } = useSnapshot(matStore);
  const room = useSnapshot(roomStore);
  const { isReplay } = useSnapshot(replayStore);
  const { permission } = useSnapshot(agentStatus);
  const { session: training } = useSnapshot(trainingStore);
  const watching =
    selfType === ygopro.StocGameMessage.MsgStart.PlayerType.Observer ||
    room.selfType === ygopro.StocTypeChange.SelfType.OBSERVER;
  const leave = () => {
    disconnectSession();
    navigate("/match");
  };
  const surrenderMenuItems: MenuProps["items"] = [
    {
      label: i18n("Cancel"),
    },
    {
      label: i18n("Confirm"),
      danger: true,
      "data-testid": "duel-surrender-confirm",
      onClick: () => {
        sendSurrender(container.conn);
      },
    },
  ].map((item, i) => ({ key: i, ...item }));

  return (
    <div
      ref={toolbarRef}
      data-testid="duel-toolbar"
      data-training-menu={!!training || undefined}
      data-live-menu={
        (!training && !watching && !isReplay && !permission) || undefined
      }
      className={styles["menu-container"]}
    >
      <ReplayControl />
      {!isReplay && !watching && allowsAgent(container.source) && (
        <AgentControl />
      )}
      {isReplay && <ReplayDecks rightClickCancelable />}
      {training && (
        <>
          <Button
            data-testid="training-restart"
            icon={<ReloadOutlined />}
            type="text"
            onClick={() => {
              const session = trainingStore.session;
              if (!session) return;
              // 重开使用保存的训练快照，连接入口负责结束旧局并重新自动准备。
              void startTraining(session).catch((error) => {
                message.error(
                  error instanceof Error
                    ? error.message
                    : trainingText("TrainingFailed"),
                );
              });
              navigate("/waitroom", { replace: true });
            }}
          >
            {trainingText("TrainingRestart")}
          </Button>
          <TrainingExitButton />
        </>
      )}
      <LiveCaseButton className={styles.caseButton} />
      <Tooltip title={i18n("History")} rootClassName={styles.readerTip}>
        <Button
          aria-label={i18n("History")}
          icon={<FileSearchOutlined />}
          onClick={displayActionHistory}
          type="text"
        />
      </Tooltip>
      <Tooltip title={i18n("ChatRoom")} rootClassName={styles.readerTip}>
        <Button
          aria-label={i18n("ChatRoom")}
          icon={<MessageFilled />}
          onClick={openChatBox}
          type="text"
        ></Button>
      </Tooltip>
      {/* 训练使用上方专属退出入口，普通观战和对局保留原退出方式。 */}
      {training ? null : watching || isReplay ? (
        <Button
          data-testid="duel-leave"
          onClick={leave}
          icon={<CloseCircleFilled />}
          type="text"
        >
          {isReplay ? i18n("LeaveReplay") : i18n("LeaveSpectating")}
        </Button>
      ) : (
        <DropdownWithTitle
          placement="topRight"
          align={{ offset: [0, -8] }}
          overlayClassName={styles.surrenderMenu}
          title={i18n("DoYouSurrunder")}
          menu={{ items: surrenderMenuItems }}
        >
          <Button
            aria-label={i18n("DoYouSurrunder")}
            className={styles.surrender}
            data-testid="duel-surrender"
            icon={<CloseCircleFilled />}
            type="text"
          ></Button>
        </DropdownWithTitle>
      )}
    </div>
  );
};

const AgentControl = () => {
  const { grantId, permission } = useSnapshot(agentStatus);
  const { t } = useTranslation("Menu");
  useEffect(() => () => stopAgent(), []);
  if (!permission) return null;
  return (
    <>
      <AgentMascot key={grantId} />
      <Button
        type="primary"
        data-testid="agent-stop"
        onClick={() => stopAgent()}
      >
        {t(permission === "play" ? "AgentPlaying" : "AgentReading")} ·{" "}
        {t("AgentStop")}
      </Button>
    </>
  );
};

const ReplayControl: React.FC = () => {
  const { isReplay, paused, waiting, currentIndex, seeking, ended, speed } =
    useSnapshot(replayStore);

  useEffect(() => {
    const advanceReplay = (event: Event) => {
      const { advanceMask } =
        (event as CustomEvent<ReplayAdvanceEventDetail>).detail ?? {};

      if (typeof advanceMask === "number") {
        replayStore.advance(advanceMask);
      } else {
        replayStore.advance();
      }
    };

    window.addEventListener(REPLAY_ADVANCE_EVENT, advanceReplay);

    return () => {
      window.removeEventListener(REPLAY_ADVANCE_EVENT, advanceReplay);
    };
  }, []);

  if (!isReplay) return <></>;

  const togglePaused = () => {
    if (replayStore.paused) replayStore.resume();
    else replayStore.pause();
  };

  return (
    <>
      <Button
        aria-label={i18next.t("ReplayModal:Restart")}
        title={i18next.t("ReplayModal:Restart")}
        data-testid="replay-restart"
        icon={<ReloadOutlined />}
        disabled={seeking}
        onClick={() => replayStore.restart()}
        type="text"
      />
      <Button
        aria-label={i18next.t("ReplayModal:Previous")}
        title={i18next.t("ReplayModal:Previous")}
        data-testid="replay-previous"
        icon={<StepBackwardFilled />}
        disabled={seeking || currentIndex <= (replayStore.keyframes[0] ?? 0)}
        onClick={() => replayStore.previous()}
        type="text"
      />
      <Tooltip
        title={
          paused
            ? i18next.t("ReplayModal:Resume")
            : i18next.t("ReplayModal:Pause")
        }
      >
        <Button
          aria-label={
            paused
              ? i18next.t("ReplayModal:Resume")
              : i18next.t("ReplayModal:Pause")
          }
          data-testid="replay-toggle"
          data-replay-index={currentIndex}
          data-replay-paused={paused}
          data-replay-waiting={waiting}
          data-replay-seeking={seeking}
          data-replay-ended={ended}
          disabled={seeking || ended}
          icon={paused ? <PlayCircleFilled /> : <PauseCircleFilled />}
          onClick={togglePaused}
          type="text"
        />
      </Tooltip>
      <Tooltip title={i18next.t("ReplayModal:Advance")}>
        <Button
          aria-label={i18next.t("ReplayModal:Advance")}
          data-testid="replay-advance"
          data-replay-default-advance-mask={DEFAULT_REPLAY_ADVANCE_MASK}
          data-replay-index={currentIndex}
          data-replay-waiting={waiting}
          disabled={!paused || !waiting || seeking || ended}
          icon={<StepForwardFilled />}
          onClick={() => replayStore.advance()}
          type="text"
        />
      </Tooltip>
      <Button
        aria-label={i18next.t("ReplayModal:NextTurn")}
        title={i18next.t("ReplayModal:NextTurn")}
        data-testid="replay-next-turn"
        icon={<FastForwardOutlined />}
        disabled={seeking || ended}
        onClick={() => replayStore.nextTurn()}
        type="text"
      />
      <Button
        aria-label={i18next.t("ReplayModal:Swap")}
        title={i18next.t("ReplayModal:Swap")}
        data-testid="replay-swap"
        icon={<SwapOutlined />}
        disabled={seeking}
        onClick={() => replayStore.swapView()}
        type="text"
      />
      <Select
        aria-label={i18next.t("ReplayModal:Speed")}
        data-testid="replay-speed"
        value={speed}
        onChange={(value) => replayStore.setSpeed(value)}
        options={[0.5, 1, 1.5, 2, 4].map((value) => ({
          value,
          label: `${value}×`,
        }))}
        style={{ width: 76 }}
      />
      {(seeking || ended) && (
        <span className={styles.replayStatus} role="status">
          {seeking
            ? i18next.t("ReplayModal:Seeking")
            : i18next.t("ReplayModal:Ended")}
        </span>
      )}
      <Button
        data-testid="replay-extract-decks"
        onClick={openReplayDecks}
        type="text"
      >
        {i18next.t("ReplayModal:ExtractDecks")}
      </Button>
    </>
  );
};

const DropdownWithTitle: React.FC<DropdownProps & { title?: string }> = (
  props,
) => {
  return <Dropdown {...props} trigger={["click"]} />;
};

const ChainIcon: React.FC<{ chainSetting: ChainSetting }> = ({
  chainSetting,
}) => {
  switch (chainSetting) {
    case ChainSetting.CHAIN_ALL:
      return <IconFont type="icon-chain-all" />;
    case ChainSetting.CHAIN_AVAILABLE:
      return (
        <QuestionCircleOutlined aria-hidden style={{ fontSize: "inherit" }} />
      );
    case ChainSetting.CHAIN_SMART:
      return <IconFont type="icon-chain" />;
    case ChainSetting.CHAIN_IGNORE:
    default:
      return <IconFont type="icon-chain-broken" />;
  }
};
