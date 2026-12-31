import React from "react";
import { useSnapshot } from "valtio";

import { yesNoState } from "@/service/duel/decisions";
import { Button } from "@/ui/controls";
import i18next from "@/ui/I18N/resources";
import { YgoCard } from "@/ui/Shared";

import { useDecisionPriority } from "../../useDecisionPriority";
import { NeosModal } from "../NeosModal";
import styles from "./index.module.scss";

export const YesNoModal: React.FC = () => {
  const { request, msg, code, confirmOnly } = useSnapshot(yesNoState);
  useDecisionPriority(request?.id);
  const submit = request?.submit;
  return (
    <NeosModal
      movable
      dock
      showEmblem={false}
      flush={code <= 0}
      className={styles.question}
      promptKey={code > 0 ? request?.id : undefined}
      title={msg}
      open={!!request}
      onRightClickCancel={confirmOnly ? undefined : () => submit?.(false)}
      width={"25rem"}
      afterClose={() => {
        if (yesNoState.request) return;
        yesNoState.msg = "";
        yesNoState.code = 0;
      }}
      footer={
        <>
          {!confirmOnly && (
            <Button data-testid="duel-yesno-no" onClick={() => submit?.(false)}>
              <span className={styles.answer}>{i18next.t("Menu:Cancel")}</span>
            </Button>
          )}
          <Button
            data-testid="duel-yesno-yes"
            type="primary"
            onClick={() => submit?.(true)}
          >
            <span className={styles.answer}>{i18next.t("Duel:Confirm")}</span>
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

export { displayYesNoModal } from "@/service/duel/decisions";
