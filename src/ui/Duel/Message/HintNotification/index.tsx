import { InfoCircleFilled, MessageOutlined } from "@ant-design/icons";
import { message, notification } from "antd";
import React, { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useSnapshot } from "valtio";

import { fetchStrings, Region } from "@/api";
import { useConfig } from "@/config";
import { HandResult, matStore, placeStore } from "@/stores";
import { registerDuelDialogReset } from "@/stores/duelDialogs";
import { useChat } from "@/ui/Shared";

import styles from "./index.module.scss";

const NeosConfig = useConfig();

let globalMsgApi: ReturnType<typeof message.useMessage>[0] | undefined;
export const HintNotification = () => {
  const { selectionHint } = useSnapshot(placeStore);
  const { t } = useTranslation("Menu");
  const matSnap = useSnapshot(matStore);
  const hintState = matSnap.hint;
  const toss = matSnap.tossResult;
  const handResults = matSnap.handResults;
  const error = matSnap.error;

  const { dialogs } = useChat(true);
  const host = useRef<HTMLDivElement>(null);
  const getContainer = () => host.current ?? document.body;
  const [msgApi, msgContextHolder] = message.useMessage({
    getContainer,
    maxCount: NeosConfig.ui.hint.maxCount,
  });
  const [notiApi, notiContextHolder] = notification.useNotification({
    stack: false,
    getContainer,
    maxCount: NeosConfig.ui.hint.maxCount,
  });

  globalMsgApi = msgApi;
  useEffect(
    () =>
      registerDuelDialogReset(() => {
        clearTimeout(destoryTimer);
        destoryTimer = undefined;
        isWaiting = false;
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
      <div className={styles.feedback}>
        {selectionHint !== null && (
          <div
            className={styles.placeHint}
            role="status"
            data-testid="duel-place-hint"
          >
            <InfoCircleFilled aria-hidden />
            <span>
              {selectionHint && selectionHint !== "?"
                ? selectionHint
                : t("SelectZone")}
            </span>
          </div>
        )}
        <div className={styles.notices} ref={host} />
      </div>
      {msgContextHolder}
      {notiContextHolder}
    </>
  );
};

// 防抖的waiting msg
let isWaiting = false;
let destoryTimer: NodeJS.Timeout | undefined;
const waitingKey = "waiting";
export const showWaiting = (open: boolean) => {
  if (open) {
    if (!isWaiting) {
      globalMsgApi?.open({
        type: "loading",
        content: fetchStrings(Region.System, 1390),
        key: waitingKey,
        duration: 0,
      });
      clearTimeout(destoryTimer);
      isWaiting = true;
      destoryTimer = undefined;
    }
  } else {
    if (!destoryTimer) {
      destoryTimer = setTimeout(() => {
        globalMsgApi?.destroy(waitingKey);
        isWaiting = false;
      }, 1000);
    }
  }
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
