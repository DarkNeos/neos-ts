import { useSnapshot } from "valtio";

import { optionState } from "@/service/duel/decisions";
import { matStore } from "@/stores";
import { Button } from "@/ui/controls";
import i18next from "@/ui/I18N/resources";
import { ScrollableArea, YgoCard } from "@/ui/Shared";

import { NeosModal } from "../NeosModal";
import styles from "./index.module.scss";

export const OptionModal = () => {
  const { title, min, options, list } = useSnapshot(optionState);
  const hint = useSnapshot(matStore.hint);
  const selecteds = list?.selected ?? [];
  const submit = list?.submit;
  return (
    <NeosModal
      movable
      title={title}
      open={!!list}
      footer={
        <Button
          type="primary"
          data-testid="duel-option-submit"
          disabled={selecteds.length !== min}
          onClick={() => submit?.()}
        >
          {i18next.t("Menu:Confirm")}
        </Button>
      }
    >
      <div data-testid="duel-option-modal" data-option-min={min}>
        {hint.esHint && <p className={styles.hint}>{hint.esHint}</p>}
        <ScrollableArea maxHeight="50vh" className={styles.container}>
          <div className={styles["check-card-group"]}>
            {options.map((option) => (
              <button
                type="button"
                key={option.response}
                className={styles["check-card"]}
                aria-pressed={selecteds.includes(option.response)}
                disabled={!list?.available(option.response)}
                onClick={() => list?.toggle(option.response)}
                data-testid="duel-option-item"
                data-option-response={option.response}
                data-option-text={option.info}
                onDoubleClick={() => list?.quick(option.response)}
              >
                <div className={styles.content}>
                  {option.card && (
                    <div
                      className={styles.source}
                      data-testid="duel-option-card"
                      data-card-code={option.card.id}
                    >
                      <YgoCard code={option.card.id} width="3.5rem" />
                      <div>
                        <span>{i18next.t("Duel:Source")}</span>
                        <strong>
                          {option.card.text.name || option.card.id}
                        </strong>
                      </div>
                    </div>
                  )}
                  <div className={styles.description}>{option.info}</div>
                </div>
              </button>
            ))}
          </div>
        </ScrollableArea>
      </div>
    </NeosModal>
  );
};

export { displayOptionModal } from "@/service/duel/decisions";
