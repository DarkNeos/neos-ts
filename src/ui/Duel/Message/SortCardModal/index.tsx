import classNames from "classnames";
import { useEffect, useState } from "react";
import { proxy, useSnapshot } from "valtio";

import { type CardMeta, sendSortCardResponse } from "@/api";
import { getUIContainer } from "@/container/compat";
import type { Offer } from "@/service/duel/agent/bridge";
import { listDialog } from "@/service/duel/agent/listDialog";
import { DuelChoice } from "@/stores/duelChoice";
import { Button } from "@/ui/controls";
import { ScrollableArea, YgoCard } from "@/ui/Shared";

import { showCardModal } from "../CardModal";
import { NeosModal } from "../NeosModal";
import styles from "./index.module.scss";

interface SortOption {
  meta: CardMeta;
  response: number;
}
interface SortCardModalProps {
  requestId: number;
  isOpen: boolean;
  options: SortOption[];
}

const localStore = proxy<SortCardModalProps>({
  requestId: 0,
  isOpen: false,
  options: [],
});

export const SortCardModal = () => {
  const { isOpen, options, requestId } = useSnapshot(localStore);
  const [selecteds, setSelecteds] = useState<number[]>([]);
  const complete = options.length > 0 && selecteds.length === options.length;

  useEffect(() => {
    setSelecteds([]);
  }, [options, isOpen]);

  const onFinish = (order = selecteds) => {
    // Bind a late click to the dialog that rendered it.
    // eslint-disable-next-line valtio/state-snapshot-rule
    if (order.length) choice.submit(order, requestId);
  };

  return (
    <NeosModal
      movable
      title="请为卡片排序"
      className={styles.sort}
      width="38.25rem"
      open={isOpen}
      footer={
        <>
          <Button onClick={() => choice.submit([], requestId)}>
            保持原顺序
          </Button>
          <Button
            data-testid="duel-sort-card-reset"
            disabled={selecteds.length === 0}
            onClick={() => {
              setSelecteds([]);
              choice.edited(requestId);
            }}
          >
            重选
          </Button>
          <Button
            data-testid="duel-sort-card-quick-select"
            disabled={options.length === 0}
            title="保留已选顺序，按列表顺序补齐并确认"
            onClick={() =>
              onFinish([
                ...selecteds,
                ...options
                  .map((option) => option.response)
                  .filter((response) => !selecteds.includes(response)),
              ])
            }
          >
            快速选择
          </Button>
          <Button
            data-testid="duel-sort-card-submit"
            type="primary"
            disabled={!complete}
            onClick={() => onFinish()}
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
                  setSelecteds((current) =>
                    current.includes(option.response)
                      ? current.filter(
                          (response) => response !== option.response,
                        )
                      : [...current, option.response],
                  );
                  choice.edited(requestId);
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

const choice = new DuelChoice<number[]>(() => {
  localStore.isOpen = false;
  localStore.options = [];
});

export const displaySortCardModal = async (
  options: SortOption[],
  offer?: Offer,
) => {
  const { conn } = getUIContainer();
  const request = choice.open({
    kind: "sort",
    eligible: () => getUIContainer().conn === conn,
    validate: (order) =>
      !order.length ||
      (order.length === options.length &&
        new Set(order).size === order.length &&
        order.every((n) => options.some((o) => o.response === n))),
    respond: (order) => {
      if (!order.length) return sendSortCardResponse(conn, [255]);
      // The wire carries each original card's rank, not the click sequence.
      const ranks = new Array<number>(order.length);
      order.forEach((index, rank) => {
        ranks[index] = rank;
      });
      return sendSortCardResponse(conn, ranks);
    },
  })!;
  localStore.requestId = request.id;
  localStore.options = options;
  localStore.isOpen = true;
  offer?.(
    listDialog(
      request,
      "sort",
      () => "Choose order",
      options.map(({ meta, response }) => ({
        info: [meta.id, meta.text.name].join(" "),
        response,
      })),
      options.length,
    ),
  );
  await request.result;
};
