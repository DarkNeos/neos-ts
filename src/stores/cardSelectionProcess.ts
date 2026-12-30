import { proxy } from "valtio/vanilla";

import type { CardSelectionRequest } from "./cardSelectionTypes";
import type {
  DuelActionInitiator,
  notifyDuelAction,
  SelectionKind,
} from "./duelAction.ts";
import {
  canCompleteSelection,
  type SelectionValue,
  validSelection,
} from "./selectionRules.ts";

type Candidate = SelectionValue & {
  response?: number;
  selected?: boolean;
  disabled?: boolean;
};
export type SelectionResponse =
  | { kind: "single"; value: number }
  | { kind: "multiple"; values: number[] };
export type SelectionCompletion<T> = { cards: readonly T[] } & (
  | { response: SelectionResponse; initiator: DuelActionInitiator }
  | { response?: undefined; initiator?: undefined }
);

export function selectionPrompt<T>(
  request: CardSelectionRequest<T>,
): SelectionKind {
  if (request.isChain) return "chain";
  if (request.single) return "toggle";
  if (request.selectionKind === "tribute" || request.selectionKind === "sum")
    return request.selectionKind;
  return "card";
}

/** 选卡的状态、合法性、响应与等待；呈现方式不参与这些规则。 */
export class CardSelectionProcess<T extends Candidate> {
  readonly state = proxy({
    active: false,
    id: 0,
    request: undefined as CardSelectionRequest<T> | undefined,
    // 只记录本次勾选在 selectables 中的索引，不预填服务器累计已选的卡。
    selected: [] as number[],
    valid: false,
  });
  private submitting = false;
  private presentation?: {
    preselect?: boolean;
    eligible?(): boolean;
    refresh?(): void;
    close?(): void;
  };
  private complete?: (result: SelectionCompletion<T>) => boolean | void;
  private resolve?: (cards: readonly T[]) => void;

  private readonly onAction?: typeof notifyDuelAction;

  // Nested card pickers return a value to their parent command without publishing it twice.
  constructor(onAction?: typeof notifyDuelAction) {
    this.onAction = onAction;
  }

  open(
    request: CardSelectionRequest<T>,
    complete?: (result: SelectionCompletion<T>) => boolean | void,
    presentation?: CardSelectionProcess<T>["presentation"],
  ) {
    // 新请求替换旧请求时，先结束旧等待，避免消息处理一直停在上一轮选卡。
    this.reset();
    this.state.id++;
    this.presentation = presentation;
    this.state.request = request;
    this.state.selected = [];
    this.state.active = true;
    this.complete = complete;
    this.refreshValidity();
    const [only] = request.selectables;
    if (
      presentation?.preselect &&
      request.selectables.length === 1 &&
      !only.disabled &&
      !only.selected &&
      this.canChoose(0)
    )
      this.toggle(0, null);
    return new Promise<readonly T[]>((resolve) => {
      this.resolve = resolve;
    });
  }

  /** Bind every callback, including a late double-click, to its original question. */
  controls(id: number) {
    const current = () => this.state.active && this.state.id === id;
    const request = this.state.request;
    const direct =
      !!request &&
      (request.single ||
        !!request.isChain ||
        (request.max === 1 &&
          !request.overflow &&
          request.min === 1 &&
          selectionPrompt(request) === "card"));
    return {
      current,
      direct,
      answer: (index: number, initiator: DuelActionInitiator) =>
        current() &&
        this.canChoose(index) &&
        (direct
          ? this.quickSubmit(index, initiator) === true
          : this.toggle(index, initiator)),
      toggle: (index: number, initiator: DuelActionInitiator = "human") =>
        current() && this.toggle(index, initiator),
      pick: (index: number, initiator: DuelActionInitiator = "human") =>
        current() &&
        this.canChoose(index) &&
        (request?.single
          ? this.quickSubmit(index, initiator)
          : this.toggle(index, initiator)),
      quick: (index: number, initiator: DuelActionInitiator = "human") =>
        current() && this.quickSubmit(index, initiator),
      submit: (initiator: DuelActionInitiator = "human") =>
        current() && this.submit(initiator),
      cancel: (initiator: DuelActionInitiator = "human") =>
        current() && this.cancel(initiator),
      finish: (initiator: DuelActionInitiator = "human") =>
        current() && this.finishSelection(initiator),
    };
  }

  toggle(index: number, initiator: DuelActionInitiator | null = "human") {
    const request = this.state.request;
    if (
      !this.state.active ||
      !request?.selectables[index] ||
      !this.canChoose(index) ||
      this.submitting ||
      this.presentation?.eligible?.() === false
    )
      return false;
    const selected = this.state.selected;
    if (selected.includes(index))
      this.state.selected = selected.filter((value) => value !== index);
    else if (this.replacesSelection()) this.state.selected = [index];
    else selected.push(index);
    this.refreshValidity();
    this.presentation?.refresh?.();
    if (initiator) this.onAction?.(selectionPrompt(request), initiator, "edit");
    return true;
  }

  canChoose(index: number) {
    const request = this.state.request;
    if (!this.state.active || !request?.selectables[index]) return false;
    if (this.state.selected.includes(index) || request.single) return true;
    // 多选候选只有还能补成合法组合时才可选；单选替换时重新计算组合。
    const next = this.replacesSelection()
      ? [request.selectables[index]]
      : [...this.chosen(), request.selectables[index]];
    const remaining = request.selectables.filter(
      (_, i) =>
        i !== index &&
        (this.replacesSelection() || !this.state.selected.includes(i)),
    );
    return canCompleteSelection(next, remaining, request.mustSelects, request);
  }

  submit(initiator: DuelActionInitiator = "human") {
    const request = this.state.request;
    if (!this.state.active || !request || !this.state.valid) return;
    return this.send(this.chosen(), initiator);
  }

  private send(chosen: T[], initiator: DuelActionInitiator) {
    const request = this.state.request!;
    // 必选卡参与最终响应，但不加入可由玩家切换的本次勾选。
    const cards = [...request.mustSelects, ...chosen];
    return this.finish({
      cards,
      initiator,
      // 连锁使用单值响应；普通和逐张选卡使用候选序号数组。
      response: request.isChain
        ? { kind: "single", value: cards[0].response! }
        : { kind: "multiple", values: cards.map((card) => card.response!) },
    });
  }

  quickSubmit(index: number, initiator: DuelActionInitiator = "human") {
    const request = this.state.request;
    const option = request?.selectables[index];
    if (
      !this.state.active ||
      !request ||
      !option ||
      !(request.single || request.max === 1) ||
      !validSelection([option], request.mustSelects, request)
    )
      return;
    return this.send([option], initiator);
  }

  cancel(initiator: DuelActionInitiator = "human") {
    if (this.state.active && this.state.request?.cancelable)
      return this.finish({
        cards: [],
        initiator,
        response: { kind: "single", value: -1 },
      });
  }

  finishSelection(initiator: DuelActionInitiator = "human") {
    // 结束累计选择和取消都发送 -1，但是否允许由各自的协议标志决定。
    if (this.state.active && this.state.request?.finishable)
      return this.finish({
        cards: [],
        initiator,
        response: { kind: "single", value: -1 },
      });
  }

  /** 请求替换或离开对局时只释放等待，不向服务器发送取消响应。 */
  reset() {
    if (!this.state.active) return;
    const complete = this.submitting ? undefined : this.complete;
    this.close();
    complete?.({ cards: [] });
  }

  private chosen() {
    const request = this.state.request!;
    return this.state.selected.map((index) => request.selectables[index]);
  }

  private replacesSelection() {
    const request = this.state.request!;
    // sum-greater 按贡献值和最小组合判断，不能把 max === 1 当作单选。
    return (
      request.single ||
      (request.max === 1 &&
        !(request.selectionKind === "sum" && request.overflow))
    );
  }

  private refreshValidity() {
    const request = this.state.request!;
    this.state.valid = validSelection(
      this.chosen(),
      request.mustSelects,
      request,
    );
  }

  private finish(result: SelectionCompletion<T>) {
    const request = this.state.request;
    if (
      !request ||
      !result.response ||
      this.submitting ||
      this.presentation?.eligible?.() === false
    )
      return false;
    const id = this.state.id;
    // Keep ownership of this wait until the sender reports its outcome.
    // It may synchronously retire this selection and open another one.
    const resolve = this.resolve;
    this.submitting = true;
    let sent = false;
    try {
      sent = this.complete?.(result) !== false;
      if (!sent) return false;
      if (this.state.id === id && this.state.active) this.close();
      this.onAction?.(selectionPrompt(request), result.initiator);
      return true;
    } catch (error) {
      // Only an explicit false is retryable. Release a failed handler's wait.
      if (this.state.id === id && this.state.active) this.close();
      throw error;
    } finally {
      if (this.state.id === id && this.state.active) this.submitting = false;
      else resolve?.(sent ? result.cards : []);
    }
  }

  private close() {
    const resolve = this.submitting ? undefined : this.resolve;
    const presentation = this.presentation;
    this.complete = this.resolve = this.presentation = undefined;
    this.submitting = false;
    this.state.active = false;
    this.state.request = undefined;
    this.state.selected = [];
    this.state.valid = false;
    try {
      presentation?.close?.();
    } catch {
      console.warn("Could not clear the card selection");
    } finally {
      resolve?.([]);
    }
  }
}
