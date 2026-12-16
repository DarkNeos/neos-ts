import { proxy, useSnapshot } from "valtio";

import {
  fetchCard,
  fetchStrings,
  Region,
  sendSelectCounterResponse,
  type ygopro,
} from "@/api";
import { getUIContainer } from "@/container/compat";
import type { Offer } from "@/service/duel/agent/bridge";
import { describeSlot } from "@/service/duel/agent/selection";
import type { Choice } from "@/service/duel/agent/session";
import { validCounterPayment } from "@/stores/counterPayment";
import type { DuelActionInitiator } from "@/stores/duelAction";
import { DuelChoice } from "@/stores/duelChoice";
import {
  bindFieldCards,
  resetFieldPrompt,
  resolveFieldCard,
} from "@/stores/fieldCards";
import { Button, InputNumber } from "@/ui/controls";
import { YgoCard } from "@/ui/Shared";

import fieldStyles from "../../PlayMat/FieldSelection/index.module.scss";
import { describeLocation } from "../../PlayMat/FieldSelection/location";
import { useDecisionPriority } from "../../useDecisionPriority";
import { NeosModal } from "../NeosModal";
import styles from "./index.module.scss";

interface CounterRequest {
  counterType: number;
  min: number;
  options: { code: number; max: number; location?: ygopro.CardLocation }[];
}

const state = proxy({
  request: undefined as CounterRequest | undefined,
  id: 0,
  counts: [] as number[],
  focused: -1,
  onBoard: false,
  other: [] as number[],
});
let release: (() => void) | undefined;
let refresh: (() => void) | undefined;
const choice = new DuelChoice<number[]>(() => {
  release?.();
  release = refresh = undefined;
  state.request = undefined;
});

function setQuantity(
  index: number,
  value: number,
  initiator: DuelActionInitiator = "human",
) {
  if (state.counts[index] === value) return;
  state.counts[index] = value;
  refresh?.();
  choice.edited(state.id, initiator);
}

export const CheckCounterModal = () => {
  const { request, counts, focused, onBoard, other, id } = useSnapshot(state);
  useDecisionPriority(onBoard && request ? id : undefined);
  if (!request) return null;
  const { min, options } = request;
  const sum = counts.reduce((total, n) => total + n, 0);
  const name = fetchStrings(
    Region.Counter,
    `0x${request.counterType.toString(16)}`,
  );
  const title = `请移除${min}个${name}`;
  const input = (index: number) => (
    <InputNumber
      className={styles["input-number"]}
      aria-label="移除数量"
      min={0}
      max={options[index].max}
      precision={0}
      value={counts[index]}
      onChange={(value) => setQuantity(index, value ?? 0)}
    />
  );
  const submit = (
    <Button
      type="primary"
      disabled={!validCounterPayment(counts, request)}
      onClick={() => choice.submit([...counts], id)}
    >
      {onBoard ? "确认" : "finish"}
    </Button>
  );
  if (onBoard)
    return (
      <div
        className={fieldStyles.bar}
        role="region"
        aria-label="移除指示物"
        data-testid="field-counter"
      >
        <span>{title}</span>
        <span>
          {sum} / {min}
        </span>
        {other.length > 0 && (
          <div className={fieldStyles.choices}>
            {other.map((i) => (
              <Button key={i} onClick={() => (state.focused = i)}>
                {describeLocation(options[i].location)} ·{" "}
                {fetchCard(options[i].code).text.name || "未知卡片"}
              </Button>
            ))}
          </div>
        )}
        {focused >= 0 && (
          <label>
            {describeLocation(options[focused].location)} {input(focused)}
          </label>
        )}
        {submit}
      </div>
    );
  return (
    <NeosModal movable title={title} open footer={submit}>
      <div className={styles.container}>
        {options.map((option, i) => (
          <div key={i}>
            <YgoCard code={option.code} className={styles.card} />
            {input(i)}
          </div>
        ))}
      </div>
    </NeosModal>
  );
};

export function displayCheckCounterModal(
  request: CounterRequest,
  container = getUIContainer(),
  offer?: Offer,
) {
  if (container.conn.cancelled || container.conn.isClosed()) return;
  resetFieldPrompt();
  const controller = new AbortController();
  const pending = choice.open({
    kind: "counter",
    signal: controller.signal,
    eligible: () => !container.conn.cancelled && !container.conn.isClosed(),
    validate: (values) => validCounterPayment(values, request),
    respond: (counts) => sendSelectCounterResponse(container.conn, counts),
  })!;
  const cards = request.options.map((option) =>
    resolveFieldCard(container, option.location),
  );
  state.id = pending.id;
  state.counts = cards.map(() => 0);
  state.focused = -1;
  state.request = request;
  state.onBoard = cards.some(Boolean);
  state.other = cards.flatMap((card, i) => (card ? [] : [i]));
  if (state.onBoard) {
    release = bindFieldCards(
      container,
      cards,
      (card, inspect) => {
        const index = cards.findIndex((c) => c?.uuid === card.uuid);
        inspect(card);
        if (index < 0) return;
        state.focused = index;
        const previous = [...state.counts];
        if (request.min === 1 && request.options[index].max > 0)
          state.counts = cards.map((_, i) => Number(i === index));
        else if (
          !state.counts[index] &&
          request.options[index].max > 0 &&
          state.counts.reduce((sum, n) => sum + n, 0) < request.min
        )
          state.counts[index] = 1;
        refresh?.();
        if (previous.some((n, i) => state.counts[i] !== n))
          choice.edited(pending.id);
      },
      () => controller.abort(),
    );
    refresh = () =>
      cards.forEach((card, i) => {
        if (card)
          card.selectInfo = {
            selectable: request.options[i].max > 0,
            selected: state.counts[i] > 0,
          };
      });
    refresh();
  }
  offer?.({
    ...pending,
    kind: "counter",
    question: () =>
      "Remove " +
      request.min +
      " counters of type " +
      request.counterType +
      ". Assigned: " +
      state.counts.join(", "),
    choices: () => {
      const result: Choice[] = [];
      const total = state.counts.reduce((a, b) => a + b, 0);
      request.options.forEach(({ location, max }, i) => {
        const label =
          "#" +
          (i + 1) +
          " " +
          describeSlot(container, location) +
          " " +
          state.counts[i] +
          "/" +
          max;
        for (const delta of [1, -1]) {
          if (
            delta === 1
              ? total >= request.min || state.counts[i] >= max
              : state.counts[i] === 0
          )
            continue;
          result.push({
            description: (delta === 1 ? "TAKE " : "RETURN ") + label,
            local: true,
            submit: (initiator) => {
              setQuantity(i, state.counts[i] + delta, initiator);
              return true;
            },
          });
        }
      });
      if (validCounterPayment(state.counts, request))
        result.push({
          description: "SUBMIT counters",
          submit: (initiator) => pending.submit([...state.counts], initiator),
        });
      return result;
    },
  });
  return pending.result;
}
