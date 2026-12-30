import { type ChoiceKind, type DuelActionInitiator } from "./duelAction.ts";
import { createDuelDialog, type DuelScope, uiScope } from "./duelDialogs.ts";

interface ChoiceRequest<T> {
  /** Omit for a nested UI chooser whose parent submits the actual command. */
  kind?: ChoiceKind | "place";
  respond(value: T, initiator: DuelActionInitiator): boolean;
  eligible?(): boolean;
  validate?(value: T): boolean;
  signal?: AbortSignal;
}

/** 每次选择独立拥有提交、取消和等待结果，发送失败后仍可重试。 */
export class DuelChoice<T> {
  private sequence = 0;
  private current?: ChoiceRequest<T> & {
    id: number;
    submitting: boolean;
    submittedValue?: T;
    abort: () => void;
  };
  private dialog: ReturnType<typeof createDuelDialog<T | undefined>>;

  private readonly scope: DuelScope;
  constructor(close: () => void, scope: DuelScope = uiScope) {
    this.scope = scope;
    this.dialog = createDuelDialog<T | undefined>(
      () => {
        const request = this.current;
        this.current = undefined;
        request?.signal?.removeEventListener("abort", request.abort);
        close();
      },
      undefined,
      false,
      scope,
    );
  }

  reset() {
    if (this.current) this.dialog.finish();
  }

  open(options: ChoiceRequest<T>) {
    if (options.signal?.aborted) return;
    this.reset();
    const request: NonNullable<typeof this.current> = {
      ...options,
      id: ++this.sequence,
      submitting: false,
      abort: () => {
        if (this.current === request) this.dialog.finish();
      },
    };
    this.current = request;
    const result = this.dialog.wait();
    request.signal?.addEventListener("abort", request.abort, { once: true });
    return {
      id: request.id,
      // The dialog wait is cancelled on replacement. The business answer
      // still belongs to the original sender if it succeeds synchronously.
      result,
      answer: result.then((value) => request.submittedValue ?? value),
      current: () => this.current === request,
      editable: () =>
        this.current === request &&
        !request.submitting &&
        !request.signal?.aborted &&
        request.eligible?.() !== false,
      cancel: request.abort,
      edited: (initiator: DuelActionInitiator) =>
        this.edited(request.id, initiator),
      submit: (value: T, initiator: DuelActionInitiator = "human") =>
        this.submit(value, request.id, initiator),
    };
  }

  edited(id: number, initiator: DuelActionInitiator = "human") {
    const request = this.current;
    if (request?.id === id && request.kind && !request.submitting)
      this.scope.events.notifyDuelAction(request.kind, initiator, "edit");
  }

  submit(
    value: T,
    id: number,
    initiator: DuelActionInitiator = "human",
  ): boolean {
    const request = this.current;
    if (
      !request ||
      request.id !== id ||
      request.submitting ||
      request.signal?.aborted ||
      request.eligible?.() === false ||
      request.validate?.(value) === false
    )
      return false;
    request.submitting = true;
    try {
      if (!request.respond(value, initiator)) return false;
      // A successful send can synchronously reset dialogs during cleanup.
      // A nested picker still needs its original wait to deliver a value.
      if (request.kind) {
        request.submittedValue = value;
        return this.scope.events.finishDuelAction(
          request.kind,
          initiator,
          () => {
            if (this.current === request) this.dialog.finish(value);
          },
        );
      }
      if (this.current !== request) return false;
      this.dialog.finish(value);
      return true;
    } catch (error) {
      if (this.current === request) this.reset();
      throw error;
    } finally {
      if (this.current === request) request.submitting = false;
    }
  }
}
