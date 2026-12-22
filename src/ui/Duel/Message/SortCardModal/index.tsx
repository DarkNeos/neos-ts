import classNames from "classnames";
import { useSnapshot } from "valtio";

import { sortState } from "@/service/duel/decisions";
import { Button } from "@/ui/controls";
import i18next from "@/ui/I18N/resources";
import { ScrollableArea, YgoCard } from "@/ui/Shared";

import { showCardModal } from "../CardModal";
import { NeosModal } from "../NeosModal";
import styles from "./index.module.scss";

export const SortCardModal = () => {
  const { options, list } = useSnapshot(sortState);
  const selecteds = list?.selected ?? [];
  const complete = options.length > 0 && selecteds.length === options.length;

  const submit = list?.submit;
  return (
    <NeosModal
      movable
      title={i18next.t("Duel:Sort")}
      className={styles.sort}
      width="38.25rem"
      open={!!list}
      footer={
        <>
          <Button onClick={() => list?.keep()}>{i18next.t("Duel:Keep")}</Button>
          <Button
            data-testid="duel-sort-card-reset"
            disabled={selecteds.length === 0}
            onClick={() => list?.clear()}
          >
            {i18next.t("Duel:Reset")}
          </Button>
          <Button
            data-testid="duel-sort-card-quick-select"
            disabled={options.length === 0}
            title={i18next.t("Duel:QuickHint")}
            onClick={() => list?.fill()}
          >
            {i18next.t("Duel:Quick")}
          </Button>
          <Button
            data-testid="duel-sort-card-submit"
            type="primary"
            disabled={!complete}
            onClick={() => submit?.()}
          >
            {i18next.t("Duel:SubmitOrder")}
          </Button>
        </>
      }
    >
      <div data-testid="duel-sort-card-modal">
        <p className={styles.hint}>{i18next.t("Duel:SortHint")}</p>
        <ScrollableArea
          className={styles.cards}
          scrollProps={{
            tabIndex: 0,
            options: {
              overflow: { x: "scroll", y: "hidden" },
              scrollbars: { autoHide: "never", theme: "os-theme-light" },
            },
          }}
        >
          {options.map((option) => {
            const order = selecteds.indexOf(option.response) + 1;
            return (
              <button
                key={option.response}
                type="button"
                className={classNames(styles.card, {
                  [styles.selected]: order > 0,
                })}
                data-testid="duel-sort-card-option"
                data-card-code={option.meta.id}
                data-card-response={option.response}
                data-card-order={order || undefined}
                aria-label={`${
                  option.meta.text.name || i18next.t("Duel:Card")
                }，${
                  order > 0
                    ? i18next.t("Duel:Order", { index: order })
                    : i18next.t("Duel:Unordered")
                }`}
                aria-pressed={order > 0}
                onClick={() => {
                  showCardModal(option);
                  list?.toggle(option.response);
                }}
              >
                <YgoCard code={option.meta.id} width="100%" />
                {order > 0 && (
                  <span className={styles.order} aria-hidden>
                    {order}
                  </span>
                )}
              </button>
            );
          })}
        </ScrollableArea>
        <p className={styles.progress} aria-live="polite">
          {i18next.t("Duel:Sorted", {
            done: selecteds.length,
            total: options.length,
          })}
        </p>
      </div>
    </NeosModal>
  );
};

export { displaySortCardModal } from "@/service/duel/decisions";
