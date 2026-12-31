// 弹窗状态独立于场上数据，退出对局时需要一起清理。
// Presentations survive receipt of a queued result, but stop on real disconnect.
type Preservation = boolean | "presentation";
import { createActionEvents, uiEvents } from "./duelAction.ts";

export class DuelScope {
  private resets = new Map<() => void, Preservation>();
  private instances = new Map<unknown, unknown>();
  version = 0;
  generation = 0;
  readonly events: ReturnType<typeof createActionEvents>;
  constructor(events = createActionEvents()) {
    this.events = events;
  }

  // Each prompt family is initialized lazily, once per seat.
  use<T>(factory: (scope: DuelScope) => T): T {
    if (!this.instances.has(factory))
      this.instances.set(factory, factory(this));
    return this.instances.get(factory) as T;
  }

  register(
    reset: () => void,
    // 结算弹窗可在意外断线后保留；主动退出仍会统一关闭。
    preserve: Preservation = false,
  ) {
    this.resets.set(reset, preserve);
    return () => {
      this.resets.delete(reset);
    };
  }

  reset(preserveResult: boolean | "result" = false) {
    this.generation++;
    this.resets.forEach((preserve, reset) => {
      if (preserveResult && preserve === true) return;
      if (preserveResult === "result" && preserve === "presentation") return;
      runDuelCleanup(reset);
    });
    this.version++;
  }
}
export const uiScope = new DuelScope(uiEvents);
export const registerDuelDialogReset = uiScope.register.bind(uiScope);
export const resetDuelDialogs = uiScope.reset.bind(uiScope);
export function markDuelPromptChange() {
  uiScope.version++;
}

export function createDuelDialog<T = void>(
  close: () => void,
  cancelledValue: T,
  preserve: Preservation = false,
  scope: DuelScope = uiScope,
) {
  let resolve: ((value: T) => void) | undefined;
  const finish = (value: T = cancelledValue) => {
    const pending = resolve;
    // 先清空等待句柄，重复关闭或同步触发 reset 时只完成一次。
    resolve = undefined;
    try {
      close();
    } finally {
      pending?.(value);
    }
  };
  scope.register(() => finish(cancelledValue), preserve);
  return {
    wait: () =>
      new Promise<T>((done) => {
        // 新弹窗替换旧弹窗时也必须结束旧等待，避免阻塞协议消息队列。
        scope.version++;
        resolve?.(cancelledValue);
        resolve = done;
      }),
    finish,
  };
}

// A broken presentation must not block other prompts or their waiters.
export function runDuelCleanup(reset: () => void) {
  try {
    reset();
    return true;
  } catch (error) {
    console.warn("Could not reset a duel dialog", error);
    return false;
  }
}
