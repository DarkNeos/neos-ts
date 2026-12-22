// 表示形式选择弹窗
import React from "react";
import { useSnapshot } from "valtio";

import { getCardImgUrl, ygopro } from "@/api";
import { positionState } from "@/service/duel/decisions";
import { Button } from "@/ui/controls";
import i18next from "@/ui/I18N/resources";

import { NeosModal } from "../NeosModal";
import styles from "./index.module.scss";

export const PositionModal = () => {
  const { request, code } = useSnapshot(positionState);
  const positions = request?.answers ?? [];
  const submit = request?.submit;
  return (
    <NeosModal
      movable
      title={i18next.t("Position:Title")}
      open={!!request}
      width="min(38.25rem, calc(100vw - 2rem))"
      centered
      footer={null}
    >
      <div className={styles.container} data-testid="duel-position-modal">
        {positions.map((position, idx) => (
          <Button
            key={idx}
            data-testid="duel-position-option"
            data-position={ygopro.CardPosition[position]}
            data-position-value={position}
            aria-label={cardPosition(position)}
            title={cardPosition(position)}
            onClick={() => submit?.(position)}
          >
            <img
              src={getCardImgUrl(
                code,
                position === ygopro.CardPosition.FACEDOWN_ATTACK ||
                  position === ygopro.CardPosition.FACEDOWN_DEFENSE,
              )}
              alt={cardPosition(position)}
              draggable={false}
              className={
                position === ygopro.CardPosition.FACEUP_DEFENSE ||
                position === ygopro.CardPosition.FACEDOWN_DEFENSE
                  ? styles.defense
                  : undefined
              }
            />
          </Button>
        ))}
      </div>
    </NeosModal>
  );
};

// Function to get card position based on language
function cardPosition(position: ygopro.CardPosition): string {
  switch (position) {
    case ygopro.CardPosition.FACEUP_ATTACK: {
      return i18next.t("Position:FACEUP_ATTACK");
    }
    case ygopro.CardPosition.FACEUP_DEFENSE: {
      return i18next.t("Position:FACEUP_DEFENSE");
    }
    case ygopro.CardPosition.FACEDOWN_ATTACK: {
      return i18next.t("Position:FACEDOWN_ATTACK");
    }
    case ygopro.CardPosition.FACEDOWN_DEFENSE: {
      return i18next.t("Position:FACEDOWN_DEFENSE");
    }
    default: {
      return "[?]";
    }
  }
}

export { displayPositionModal } from "@/service/duel/decisions";
