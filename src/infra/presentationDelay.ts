import { subscribe } from "valtio";

import { registerDuelDialogReset } from "@/stores/duelDialogs";
import { settingStore } from "@/stores/settingStore";

import { presentationDuration } from "./duelAnimation";
import { replayDuration, replayPresentation } from "./replayPresentation";

/** 演出停留时间；取消、后台和关闭动画均立即释放等待。 */
export function presentationDelay(
  duration: number,
  signal?: AbortSignal,
  timing: "animation" | "reading" = "animation",
) {
  if (
    signal?.aborted ||
    document.hidden ||
    replayPresentation.seeking ||
    !settingStore.animation.enabled
  )
    return Promise.resolve();
  return new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", skip);
      unsubscribe();
      unregister();
      signal?.removeEventListener("abort", finish);
      resolve();
    };
    const skip = () => {
      if (document.hidden || !settingStore.animation.enabled) finish();
    };
    // 阅读停留仅受录像倍速影响，实战动画加速仍保留完整阅读时间。
    const timer = setTimeout(
      finish,
      timing === "reading"
        ? replayDuration(duration)
        : presentationDuration(duration),
    );
    document.addEventListener("visibilitychange", skip);
    const unsubscribe = subscribe(settingStore.animation, skip, true);
    const unregister = registerDuelDialogReset(finish);
    signal?.addEventListener("abort", finish, { once: true });
  });
}
