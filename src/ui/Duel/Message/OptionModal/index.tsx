import { useEffect, useState } from "react";
import { proxy, useSnapshot } from "valtio";

import { type CardMeta, sendSelectOptionResponse } from "@/api";
import { getUIContainer } from "@/container/compat";
import type { Offer } from "@/service/duel/agent/bridge";
import { listDialog } from "@/service/duel/agent/listDialog";
import { matStore } from "@/stores";
import type { DuelActionInitiator } from "@/stores/duelAction";
import { DuelChoice } from "@/stores/duelChoice";
import { Button } from "@/ui/controls";
import { ScrollableArea, YgoCard } from "@/ui/Shared";

import { NeosModal } from "../NeosModal";
import styles from "./index.module.scss";
import { toggleOption } from "./toggleOption";

type Options = { info: string; response: number; card?: CardMeta }[];

const defaultStore = {
  title: "",
  isOpen: false,
  requestId: 0,
  min: 1,
  options: [] satisfies Options as Options,
};
const store = proxy({ ...defaultStore });

export const OptionModal = () => {
  const snap = useSnapshot(store);
  const { title, isOpen, min, options, requestId } = snap;
  const hint = useSnapshot(matStore.hint);
  const [selecteds, setSelecteds] = useState<number[]>([]);

  const onSummit = () => {
    // eslint-disable-next-line valtio/state-snapshot-rule -- 旧事件必须携带原请求编号。
    choice.submit(selecteds, requestId);
  };

  useEffect(() => {
    setSelecteds([]);
  }, [requestId]);

  const onQuickSelect = (response: number) => {
    // eslint-disable-next-line valtio/state-snapshot-rule -- 旧事件必须携带原请求编号。
    if (store.min === 1) choice.submit([response], requestId);
  };

  return (
    <NeosModal
      movable
      title={title}
      open={isOpen}
      footer={
        <Button
          type="primary"
          data-testid="duel-option-submit"
          disabled={selecteds.length !== min}
          onClick={onSummit}
        >
          确定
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
                onClick={() => {
                  setSelecteds((previous) =>
                    toggleOption(previous, option.response, min),
                  );
                  choice.edited(requestId);
                }}
                data-testid="duel-option-item"
                data-option-response={option.response}
                data-option-text={option.info}
                onDoubleClick={() => onQuickSelect(option.response)}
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
                        <span>效果来源</span>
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

const choice = new DuelChoice<number[]>(() => {
  store.isOpen = false;
  store.title = "";
  store.options = [];
});

const responseOf = (values: number[]) =>
  values.reduce((result, value) => result | value, 0);

function presentOptions(
  title: string,
  options: Options,
  min: number,
  adapter: {
    offer?: Offer;
    kind?: "option";
    respond(response: number, initiator: DuelActionInitiator): boolean;
    eligible?(): boolean;
    signal?: AbortSignal;
  },
) {
  const request = choice.open({
    ...adapter,
    respond: (values, initiator) =>
      adapter.respond(responseOf(values), initiator),
    validate: (values) =>
      values.length === min &&
      new Set(values).size === values.length &&
      values.every((value) =>
        options.some((option) => option.response === value),
      ),
  });
  if (!request) return Promise.resolve(undefined);
  store.title = title;
  store.options = options;
  store.min = min;
  store.requestId = request.id;
  store.isOpen = true;
  adapter.offer?.(
    listDialog(
      request,
      "option",
      () => [matStore.hint.esHint, title].filter(Boolean).join(" "),
      options,
      min,
    ),
  );
  return request.result.then((values) => values && responseOf(values));
}

export const displayOptionModal = (
  title: string,
  options: Options,
  min: number,
  offer?: Offer,
) => {
  const conn = getUIContainer().conn;
  return presentOptions(title, options, min, {
    offer,
    kind: "option",
    eligible: () => getUIContainer().conn === conn,
    respond: (response) => sendSelectOptionResponse(conn, response),
  });
};

export const chooseOption = (
  title: string,
  options: Options,
  signal: AbortSignal,
) => presentOptions(title, options, 1, { respond: () => true, signal });
