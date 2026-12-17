// 弹窗状态独立于场上数据，退出对局时需要一起清理。
// Presentations survive receipt of a queued result, but stop on real disconnect.
type Preservation = boolean | "presentation";
const resets = new Map<() => void, Preservation>();

export function registerDuelDialogReset(
  reset: () => void,
  // 结算弹窗可在意外断线后保留；主动退出仍会统一关闭。
  preserve: Preservation = false,
) {
  resets.set(reset, preserve);
  return () => {
    resets.delete(reset);
  };
}

// Post-send cleanup must not touch a replacement, including local pickers
// opened between game messages.
export let duelPromptVersion = 0;
export function markDuelPromptChange() {
  duelPromptVersion++;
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

export function resetDuelDialogs(preserveResult: boolean | "result" = false) {
  resets.forEach((preserve, reset) => {
    if (preserveResult && preserve === true) return;
    if (preserveResult === "result" && preserve === "presentation") return;
    runDuelCleanup(reset);
  });
  markDuelPromptChange();
}

export function createDuelDialog<T = void>(
  close: () => void,
  cancelledValue: T,
  preserve: Preservation = false,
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
  registerDuelDialogReset(() => finish(cancelledValue), preserve);
  return {
    wait: () =>
      new Promise<T>((done) => {
        // 新弹窗替换旧弹窗时也必须结束旧等待，避免阻塞协议消息队列。
        markDuelPromptChange();
        resolve?.(cancelledValue);
        resolve = done;
      }),
    finish,
  };
}
