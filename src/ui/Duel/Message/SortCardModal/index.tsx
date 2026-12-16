import classNames from "classnames";
import { useSnapshot } from "valtio";

import { sortState } from "@/service/duel/decisions";
import { Button } from "@/ui/controls";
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
      title="请为卡片排序"
      className={styles.sort}
      width="38.25rem"
      open={!!list}
      footer={
        <>
          <Button onClick={() => list?.keep()}>保持原顺序</Button>
          <Button
            data-testid="duel-sort-card-reset"
            disabled={selecteds.length === 0}
            onClick={() => list?.clear()}
          >
            重选
          </Button>
          <Button
            data-testid="duel-sort-card-quick-select"
            disabled={options.length === 0}
            title="保留已选顺序，按列表顺序补齐并确认"
            onClick={() => list?.fill()}
          >
            快速选择
          </Button>
          <Button
            data-testid="duel-sort-card-submit"
            type="primary"
            disabled={!complete}
            onClick={() => submit?.()}
          >
            确认顺序
          </Button>
        </>
      }
    >
      <div data-testid="duel-sort-card-modal">
        <p className={styles.hint}>
          按顺序点击卡片，标记 1、2、3…；再次点击可取消并重新排序。
        </p>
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
                aria-label={`${option.meta.text.name || "卡片"}，${
                  order > 0 ? `顺序 ${order}` : "未排序"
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
          已排序 {selecteds.length} / {options.length}
        </p>
      </div>
    </NeosModal>
  );
};

export { displaySortCardModal } from "@/service/duel/decisions";
