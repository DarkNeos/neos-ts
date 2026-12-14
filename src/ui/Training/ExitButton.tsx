import { CloseCircleFilled } from "@ant-design/icons";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useSnapshot } from "valtio";

import { sendSurrender } from "@/api";
import { getUIContainer } from "@/container/compat";
import { matStore, replayStore, resetUniverse, trainingStore } from "@/stores";
import { Button, useFeedback } from "@/ui/controls";
import { cancelOnRightClick } from "@/ui/Duel/cancelOnRightClick";
import { endModalStore } from "@/ui/Duel/Message/EndModal";
import { disconnectSession } from "@/ui/Match/util";
import { LobbyDialog } from "@/ui/Shared/LobbyDialog";

export const TrainingExitButton = () => {
  const [open, setOpen] = useState(false);
  const { savingReplay } = useSnapshot(trainingStore);
  const { message } = useFeedback();
  const { t } = useTranslation("BuildDeck");
  const navigate = useNavigate();
  const leave = () => {
    setOpen(false);
    disconnectSession();
    resetUniverse();
    navigate("/build", { replace: true });
  };
  const saveAndLeave = async () => {
    const session = trainingStore.session;
    if (!session || trainingStore.savingReplay) return;
    const conn = getUIContainer().conn;
    trainingStore.savingReplay = true;
    try {
      // 先结束训练，让服务器生成完整录像；收到数据前保留连接和当前记录。
      if (!conn.isClosed() && !matStore.duelEnd && !endModalStore.isOpen)
        sendSurrender(conn);
      const complete = conn.isClosed()
        ? replayStore.serverReplays >= replayStore.recordedGames
        : await replayStore.waitForServerReplay();
      // 浏览器返回或新会话已替换本次训练时，不再下载或跳转。
      if (trainingStore.session !== session) return;
      replayStore.download();
      if (!complete) message.info(t("ReplayModal:TrainingSavedWithoutDecks"));
      leave();
    } catch {
      if (trainingStore.session === session)
        message.error(t("TrainingSaveFailed"));
    } finally {
      if (trainingStore.session === session) trainingStore.savingReplay = false;
    }
  };

  return (
    <>
      <Button
        data-testid="training-return-editor"
        icon={<CloseCircleFilled />}
        type="text"
        onClick={() => setOpen(true)}
      >
        {t("TrainingReturnToEditor")}
      </Button>
      <LobbyDialog
        title={t("TrainingExit")}
        open={open}
        centered
        zIndex={3200}
        closable={!savingReplay}
        maskClosable={!savingReplay}
        keyboard={!savingReplay}
        onCancel={() => setOpen(false)}
        wrapProps={{
          onContextMenu: cancelOnRightClick(
            open && !savingReplay ? () => setOpen(false) : undefined,
          ),
        }}
        footer={[
          <Button
            key="continue"
            disabled={savingReplay}
            onClick={() => setOpen(false)}
          >
            {t("TrainingContinue")}
          </Button>,
          <Button
            key="leave"
            data-testid="training-exit-discard"
            disabled={savingReplay}
            onClick={leave}
          >
            {t("TrainingExitWithoutSaving")}
          </Button>,
          <Button
            key="save"
            data-testid="training-exit-save"
            type="primary"
            loading={savingReplay}
            onClick={() => void saveAndLeave()}
          >
            {t("TrainingSaveAndExit")}
          </Button>,
        ]}
      >
        <p>{savingReplay ? t("TrainingEnding") : t("TrainingExitHint")}</p>
      </LobbyDialog>
    </>
  );
};
