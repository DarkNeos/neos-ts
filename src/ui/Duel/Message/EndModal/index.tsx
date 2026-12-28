import React from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { proxy, ref, useSnapshot } from "valtio";

import { fetchStrings, Region } from "@/api";
import { getUIContainer } from "@/container/compat";
import {
  matStore,
  replayStore,
  resetUniverse,
  roomStore,
  trainingStore,
} from "@/stores";
import { createDuelDialog } from "@/stores/duelDialogs";
import { useFeedback } from "@/ui/controls";
import i18next from "@/ui/I18N/resources";
import {
  customRoomResult,
  disconnectSession,
  queuedRoomEnd,
} from "@/ui/Match/util";

import { NeosModal } from "../NeosModal";
import styles from "./index.module.scss";

interface EndProps {
  isOpen: boolean;
  isWin: boolean | null;
  reason?: string;
  saving?: { games: number; spectatorAdvanced: boolean };
}

const defaultProps: EndProps = {
  isOpen: false,
  isWin: false,
};

export const endModalStore = proxy({ ...defaultProps });

export const EndModal: React.FC = () => {
  const { t } = useTranslation("ReplayModal");
  const container = getUIContainer();
  const { message } = useFeedback();
  const { isOpen, isWin, reason, saving } = useSnapshot(endModalStore);
  const { isReplay } = useSnapshot(replayStore);
  const navigate = useNavigate();

  const onReturn = () => {
    // 仅 MC 观战有已排队的后局结算时，断线后仍需先派发该结果。
    const request = endModalStore.saving;
    if (
      isReplay ||
      (request?.spectatorAdvanced &&
        replayStore.hasCurrentResult &&
        !container.conn.cancelled)
    ) {
      closeEndModal();
      return;
    }
    // 训练结果页退出时清理连接并回编辑器，未保存卡组由编辑器状态保留。
    if (trainingStore.session) {
      disconnectSession();
      resetUniverse();
      navigate("/build", { replace: true });
      return;
    }
    // WIN is final for singles and tag. In matches let the dispatcher reach
    // CHANGE_SIDE or DUEL_END, even if the socket closed behind the dialog.
    if (customRoomResult()) {
      closeEndModal();
      if (roomStore.mode !== 1) matStore.duelEnd = true;
      else if (container.conn.isClosed() && !queuedRoomEnd()) {
        message.info(t("ServerClosed"));
        navigate("/match");
      }
      return;
    }
    // 单局无需等待下一局，主动退出以免被延迟的服务器结束通知留在场上。
    if (roomStore.isSinglePlayer || roomStore.mode === 0) {
      disconnectSession();
      resetUniverse();
      navigate("/match", { replace: true });
      return;
    }
    // 多局保留结算场地，直到换副卡组、整场结束或下一局开局。
    closeEndModal();

    if (container.conn.isClosed()) {
      message.info(t("ServerClosed"));

      navigate("/match");
    }
  };

  return (
    <NeosModal
      title={fetchStrings(Region.System, 1500)}
      open={isOpen}
      zIndex={3100}
      okText={isReplay ? t("ContinueWatching") : t("SaveReplay")}
      cancelText={isReplay ? t("Close") : t("SkipSaving")}
      confirmLoading={!!saving}
      onOk={async () => {
        if (endModalStore.saving) return;
        const request = ref({
          games: replayStore.recordedGames,
          spectatorAdvanced: false,
        });
        endModalStore.saving = request;
        try {
          if (!isReplay) {
            const { games } = request;
            const complete = container.conn.isClosed()
              ? replayStore.serverReplays >= games
              : await replayStore.waitForServerReplay();
            if (
              endModalStore.saving !== request ||
              getUIContainer() !== container
            )
              return;
            if (!complete) message.info(t("SavedWithoutDecks"));
            replayStore.download(request.spectatorAdvanced ? games : undefined);
          }
          onReturn();
        } finally {
          if (endModalStore.saving === request)
            endModalStore.saving = undefined;
        }
      }}
      onCancel={onReturn}
      onRightClickCancel={onReturn}
    >
      <div
        className={styles["end-container"]}
        data-testid="duel-end-modal"
        data-duel-result={isWin === null ? "draw" : isWin ? "win" : "defeated"}
      >
        <p className={styles.result} data-testid="duel-end-result">
          {isWin === null
            ? i18next.t("Duel:Draw")
            : isWin
            ? i18next.t("Duel:Win")
            : i18next.t("Duel:Loss")}
        </p>
        <p className={styles.reason}>{reason}</p>
        {isReplay ? <></> : <p>{fetchStrings(Region.System, 1340)}</p>}
      </div>
    </NeosModal>
  );
};

const dialog = createDuelDialog(
  () => {
    endModalStore.isOpen = false;
    endModalStore.isWin = false;
    endModalStore.reason = undefined;
    endModalStore.saving = undefined;
  },
  undefined,
  true,
);
const closeEndModal = dialog.finish;

// 用户已主动保存时由本次保存结束结算，等待期间仍正常接收录像和下一局数据。
export const advanceSpectatorResult = () => {
  const request = endModalStore.saving;
  if (request) request.spectatorAdvanced = true;
  else closeEndModal();
};

export const displayEndModal = async (
  isWin: boolean | null,
  reason?: string,
) => {
  endModalStore.saving = undefined;
  endModalStore.isWin = isWin;
  endModalStore.reason = reason;
  endModalStore.isOpen = true;
  await dialog.wait();
};
