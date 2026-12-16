// 表示形式选择弹窗
import React from "react";
import { proxy, useSnapshot } from "valtio";

import { getCardImgUrl, sendSelectPositionResponse, ygopro } from "@/api";
import { getUIContainer } from "@/container/compat";
import { getLanguage, type Language } from "@/infra/language";
import type { Offer } from "@/service/duel/agent/bridge";
import { DuelChoice } from "@/stores/duelChoice";
import { Button } from "@/ui/controls";

import { NeosModal } from "../NeosModal";
import styles from "./index.module.scss";

interface PositionModalProps {
  isOpen: boolean;
  code: number;
  positions: ygopro.CardPosition[];
  requestId: number;
}
const defaultProps = { isOpen: false, positions: [], code: 0, requestId: 0 };

const localStore = proxy<PositionModalProps>({ ...defaultProps });

interface PositionTranslations {
  Title: string;
  FACEUP_ATTACK: string;
  FACEUP_DEFENSE: string;
  FACEDOWN_ATTACK: string;
  FACEDOWN_DEFENSE: string;
}

const language = getLanguage();

// Define translations for different languages (I18N)
const translations: Record<Language, PositionTranslations> = {
  en: {
    Title: "Please select a position",
    FACEUP_ATTACK: "Face-Up Attack",
    FACEUP_DEFENSE: "Face-Up Defense",
    FACEDOWN_ATTACK: "Face-Down Attack",
    FACEDOWN_DEFENSE: "Face-Down Defense",
  },
  br: {
    Title: "Por favor, selecione uma posição",
    FACEUP_ATTACK: "Ataque com a Face para Cima",
    FACEUP_DEFENSE: "Defesa com a Face para Cima",
    FACEDOWN_ATTACK: "Ataque com a Face para Baixo",
    FACEDOWN_DEFENSE: "Defesa com a Face para Baixo",
  },
  cn: {
    Title: "请选择表示形式",
    FACEUP_ATTACK: "正面攻击形式",
    FACEUP_DEFENSE: "正面防守形式",
    FACEDOWN_ATTACK: "背面攻击形式",
    FACEDOWN_DEFENSE: "背面防守形式",
  },
};

export const PositionModal = () => {
  const { isOpen, positions, code, requestId } = useSnapshot(localStore);

  const onSummit = (position: ygopro.CardPosition) => {
    // eslint-disable-next-line valtio/state-snapshot-rule -- 旧事件必须携带原请求编号。
    choice.submit(position, requestId);
  };

  return (
    <NeosModal
      movable
      title={translations[language].Title}
      open={isOpen}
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
            onClick={() => onSummit(position)}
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
  const messages = translations[language];

  switch (position) {
    case ygopro.CardPosition.FACEUP_ATTACK: {
      return messages.FACEUP_ATTACK;
    }
    case ygopro.CardPosition.FACEUP_DEFENSE: {
      return messages.FACEUP_DEFENSE;
    }
    case ygopro.CardPosition.FACEDOWN_ATTACK: {
      return messages.FACEDOWN_ATTACK;
    }
    case ygopro.CardPosition.FACEDOWN_DEFENSE: {
      return messages.FACEDOWN_DEFENSE;
    }
    default: {
      return "[?]";
    }
  }
}

const choice = new DuelChoice<ygopro.CardPosition>(() => {
  localStore.isOpen = false;
  localStore.positions = [];
  localStore.code = 0;
});

export const displayPositionModal = async (
  positions: ygopro.CardPosition[],
  code = 0,
  offer?: Offer,
) => {
  const conn = getUIContainer().conn;
  const request = choice.open({
    kind: "position",
    eligible: () => getUIContainer().conn === conn,
    validate: (position) => positions.includes(position),
    respond: (position) => sendSelectPositionResponse(conn, position),
  });
  if (!request) return;
  localStore.code = code;
  localStore.positions = positions;
  localStore.requestId = request.id;
  localStore.isOpen = true;
  offer?.({
    ...request,
    kind: "position",
    question: () => "Choose a position for " + code,
    choices: () =>
      positions.map((pos) => ({
        description: "POSITION " + ygopro.CardPosition[pos],
        submit: (initiator) => request.submit(pos, initiator),
      })),
  });
  await request.result;
};
