import React from "react";
import { proxy, useSnapshot } from "valtio";

import { sendSelectEffectYnResponse } from "@/api";
import { getUIContainer } from "@/container/compat";
import type { Offer } from "@/service/duel/agent/bridge";
import { matStore } from "@/stores";
import { DuelChoice } from "@/stores/duelChoice";
import { Button } from "@/ui/controls";
import { YgoCard } from "@/ui/Shared";

import { useDecisionPriority } from "../../useDecisionPriority";
import { NeosModal } from "../NeosModal";
import styles from "./index.module.scss";

interface YesNoModalProps {
  isOpen: boolean;
  msg: string;
  code: number;
  confirmOnly: boolean;
  requestId: number;
}
const defaultProps = {
  isOpen: false,
  msg: "",
  code: 0,
  confirmOnly: false,
  requestId: 0,
};

const localStore = proxy<YesNoModalProps>({ ...defaultProps });

export const YesNoModal: React.FC = () => {
  const { isOpen, msg, code, confirmOnly, requestId } = useSnapshot(localStore);
  useDecisionPriority(isOpen ? requestId : undefined);
  const submit = (yes: boolean) => {
    // eslint-disable-next-line valtio/state-snapshot-rule -- 旧事件必须携带原请求编号。
    choice.submit(yes, requestId);
  };

  return (
    <NeosModal
      movable
      dock
      showEmblem={false}
      flush={code <= 0}
      className={styles.question}
      title={msg}
      open={isOpen}
      onRightClickCancel={confirmOnly ? undefined : () => submit(false)}
      width={"25rem"}
      afterClose={() => {
        if (localStore.isOpen) return;
        localStore.msg = "";
        localStore.code = 0;
      }}
      footer={
        <>
          {!confirmOnly && (
            <Button data-testid="duel-yesno-no" onClick={() => submit(false)}>
              取消
            </Button>
          )}
          <Button
            data-testid="duel-yesno-yes"
            type="primary"
            onClick={() => submit(true)}
          >
            确认
          </Button>
        </>
      }
    >
      <div data-testid="duel-yesno-modal">
        {code > 0 && (
          <div
            className={styles.card}
            data-testid="duel-yesno-card"
            data-card-code={code}
          >
            <YgoCard code={code} />
          </div>
        )}
      </div>
    </NeosModal>
  );
};

const choice = new DuelChoice<boolean>(() => {
  localStore.isOpen = false;
  // 退出动画期间保留标题，动画结束后再清理消息。
});

export const displayYesNoModal = async (
  msg: string,
  confirmOnly = false,
  code = 0,
  offer?: Offer,
) => {
  const conn = getUIContainer().conn;
  const request = choice.open({
    kind: confirmOnly ? "confirm" : "yesNo",
    eligible: () => getUIContainer().conn === conn,
    respond: (yes) => confirmOnly || sendSelectEffectYnResponse(conn, yes),
  });
  if (!request) return false;
  // Consume the hint here. A later prompt can open during the exit animation.
  const title = [matStore.hint.esHint, msg].filter(Boolean).join(" ");
  matStore.hint.esHint = undefined;
  localStore.msg = title;
  localStore.code = code;
  localStore.confirmOnly = confirmOnly;
  localStore.requestId = request.id;
  localStore.isOpen = true;
  offer?.({
    ...request,
    kind: confirmOnly ? "confirm" : "yesNo",
    question: () => [title, code || ""].filter(Boolean).join(" "),
    choices: () =>
      confirmOnly
        ? [
            {
              description: "CONFIRM",
              submit: (initiator) => request.submit(true, initiator),
            },
          ]
        : [true, false].map((yes) => ({
            description: yes ? "YES" : "NO",
            submit: (initiator) => request.submit(yes, initiator),
          })),
  });
  return (await request.result) ?? false;
};
