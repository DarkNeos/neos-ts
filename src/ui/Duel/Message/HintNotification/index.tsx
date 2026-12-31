import { LoadingOutlined, MessageOutlined } from "@ant-design/icons";
import React, { useEffect, useState } from "react";
import { useSnapshot } from "valtio";

import { fetchStrings, Region } from "@/api";
import { useConfig } from "@/config";
import { HandResult, matStore } from "@/stores";
import { registerDuelDialogReset } from "@/stores/duelDialogs";
import { useNotices } from "@/ui/controls";
import i18next from "@/ui/I18N/resources";
import { useChat } from "@/ui/Shared";

import { usePanelBounds } from "../../usePanelBounds";
import styles from "./index.module.scss";

const NeosConfig = useConfig();

export const HintNotification = () => {
  const [notices, setNotices] = useState<HTMLDivElement | null>(null);
  usePanelBounds(notices, "--duel-notice-height");
  const matSnap = useSnapshot(matStore);
  const hintState = matSnap.hint;
  const toss = matSnap.tossResult;
  const handResults = matSnap.handResults;
  const error = matSnap.error;

  const { dialogs } = useChat(true);
  const [msgApi, msgContextHolder] = useNotices(NeosConfig.ui.hint.maxCount);
  const [notiApi, notiContextHolder] = useNotices(NeosConfig.ui.hint.maxCount);
  useEffect(
    () =>
      registerDuelDialogReset(() => {
        msgApi.destroy();
        notiApi.destroy();
      }),
    [msgApi, notiApi],
  );
  useEffect(() => {
    if (hintState && hintState.msg) {
      msgApi.info(`${hintState.msg}`);
    }
  }, [hintState.msg]);

  useEffect(() => {
    if (toss) {
      msgApi.info(`${toss}`);
    }
  }, [toss]);

  useEffect(() => {
    const meHand = handResults.me;
    const opHand = handResults.op;
    if (meHand !== HandResult.UNKNOWN && opHand !== HandResult.UNKNOWN) {
      msgApi.info(
        i18next.t("Hint:Hands", {
          me: getHandResultText(meHand),
          op: getHandResultText(opHand),
        }),
      );
    }
  }, [handResults]);

  useEffect(() => {
    if (error !== "") {
      msgApi.error(error);
    }
  }, [error]);

  useEffect(() => {
    const latest = dialogs.at(-1);
    if (latest) {
      notiApi.open({
        className: styles.chat,
        message: (
          <span className={styles.sender}>
            <MessageOutlined aria-hidden />
            <strong title={latest.name}>{latest.name}</strong>
          </span>
        ),
        description: latest.content,
      });
    }
  }, [dialogs]);

  return (
    <>
      <div ref={setNotices} className={`duel-notices ${styles.notices}`}>
        {matSnap.waitingForPlayer && (
          <div
            className={styles.waiting}
            role="status"
            data-testid="duel-waiting"
          >
            <LoadingOutlined aria-hidden /> {fetchStrings(Region.System, 1390)}
          </div>
        )}
        {msgContextHolder}
        {notiContextHolder}
      </div>
    </>
  );
};

function getHandResultText(res: HandResult): string {
  switch (res) {
    case HandResult.UNKNOWN:
      return "[?]";
    case HandResult.ROCK:
      return i18next.t("Duel:Rock");
    case HandResult.PAPER:
      return i18next.t("WaitRoom:Paper");
    case HandResult.SCISSOR:
      return i18next.t("WaitRoom:Scissors");
  }
}
