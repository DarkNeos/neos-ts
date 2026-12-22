import { useEffect } from "react";
import { useSnapshot } from "valtio";

import { revealState } from "@/service/duel/decisions";
import { Button } from "@/ui/controls";
import i18next from "@/ui/I18N/resources";
import { ScrollableArea, YgoCard } from "@/ui/Shared";

import { showCardModal } from "../CardModal";
import { NeosModal } from "../NeosModal";
import styles from "./index.module.scss";

export const ConfirmCardsModal = () => {
  const { request, cards } = useSnapshot(revealState);
  useEffect(() => () => revealState.request?.cancel(), []);
  const submit = request?.submit;
  return (
    <NeosModal
      movable
      title={i18next.t("Duel:ConfirmCards", { count: cards.length })}
      open={!!request}
      width="38.25rem"
      closable={false}
      keyboard={false}
      footer={
        <Button
          type="primary"
          data-testid="duel-confirm-cards-finish"
          onClick={() => submit?.(true)}
        >
          {i18next.t("Match:Done")}
        </Button>
      }
    >
      <ScrollableArea maxHeight="50vh">
        <div className={styles.cards} data-testid="duel-confirm-cards-modal">
          {cards.map((card) => (
            <button
              type="button"
              key={card.uuid}
              className={styles.card}
              data-testid="duel-confirm-card"
              data-card-code={card.meta.id}
              aria-label={
                card.meta.text.name ||
                i18next.t("Match:AIPreviewCard", { code: card.meta.id })
              }
              onClick={() => showCardModal(card)}
            >
              <YgoCard code={card.meta.id} />
            </button>
          ))}
        </div>
      </ScrollableArea>
    </NeosModal>
  );
};

export { displayConfirmCardsModal } from "@/service/duel/decisions";
