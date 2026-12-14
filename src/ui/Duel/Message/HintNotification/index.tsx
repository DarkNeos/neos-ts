import { LoadingOutlined, MessageOutlined } from "@ant-design/icons";
import React, { useEffect } from "react";
import { useSnapshot } from "valtio";

import { fetchStrings, Region } from "@/api";
import { useConfig } from "@/config";
import { HandResult, matStore } from "@/stores";
import { registerDuelDialogReset } from "@/stores/duelDialogs";
import { useNotices } from "@/ui/controls";
import { useChat } from "@/ui/Shared";

import styles from "./index.module.scss";

const NeosConfig = useConfig();

export const HintNotification = () => {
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

  // TODO: I18n
  useEffect(() => {
    const meHand = handResults.me;
    const opHand = handResults.op;
    if (meHand !== HandResult.UNKNOWN && opHand !== HandResult.UNKNOWN) {
      msgApi.info(
        `{我方出示${getHandResultText(meHand)}，对方出示${getHandResultText(
          opHand,
        )}}`,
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
      <div className={`duel-notices ${styles.notices}`}>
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

// TODO: I18n
function getHandResultText(res: HandResult): string {
  switch (res) {
    case HandResult.UNKNOWN:
      return "[?]";
    case HandResult.ROCK:
      return "拳头";
    case HandResult.PAPER:
      return "布";
    case HandResult.SCISSOR:
      return "剪刀";
  }
}
