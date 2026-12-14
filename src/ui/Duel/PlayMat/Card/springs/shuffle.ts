import { easings } from "@react-spring/web";

import { duelAnimation, duelDuration } from "@/infra/duelAnimation";
import type { CardType } from "@/stores";
import { settingStore } from "@/stores/settingStore";

import { handShufflePath } from "./handShuffle";
import type { SpringApi } from "./types";
import { asyncStart, setImmediate } from "./utils";

export interface ShuffleOptions {
  signal?: AbortSignal;
  /** 手牌翻到背面后换牌，跳过演出时立即执行。 */
  onCovered?: () => void;
}

export const shuffle = async ({
  card,
  api,
  options,
}: {
  card: CardType;
  api: SpringApi;
  options?: ShuffleOptions;
}) => {
  const signal = options?.signal;
  if (signal?.aborted) return;
  if (document.hidden || !settingStore.animation.enabled) {
    if (options?.onCovered) {
      options.onCovered();
      setImmediate(api, { ry: card.code > 0 ? 0 : 180 });
    }
    return;
  }
  const current = { ...api.current[0].get() };
  const configs = Object.fromEntries(
    Object.entries(api.current[0].springs).map(([key, spring]) => [
      key,
      { ...spring.animation.config },
    ]),
  );
  const cancel = () => {
    api.stop();
    setImmediate(api, current);
  };
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    if (options?.onCovered) {
      const path = handShufflePath(current, card.location.sequence);
      const timing = duelAnimation.handShuffle;
      const start = asyncStart(api);
      const config = (duration: number) => ({
        duration: duelDuration(duration),
        easing: easings.easeInOutSine,
        clamp: true,
      });
      // 手牌的静止朝向由已知卡号决定，可能刚被查询消息更新。
      current.ry = card.code > 0 ? 0 : 180;
      setImmediate(api, { ry: current.ry });
      await start({ ...path.gather, config: config(timing.gather) });
      if (signal?.aborted) return;
      options.onCovered();
      current.ry = card.code > 0 ? 0 : 180;
      await start({ ...path.split, config: config(timing.split) });
      if (signal?.aborted) return;
      await start({ ...path.cross, config: config(timing.cross) });
      if (signal?.aborted) return;
      await start({ ...current, config: config(timing.spread) });
      return;
    }
    const config = {
      duration: duelDuration(duelAnimation.shuffle) / 3,
      easing: easings.easeInOutCubic,
      clamp: true,
    };
    const distance = current.height * 0.3;
    const direction = card.location.sequence % 2 === 0 ? 1 : -1;
    await asyncStart(api)({
      x: current.x + distance * direction,
      rz: current.rz + 5 * direction,
      config,
    });
    if (signal?.aborted) return;
    await asyncStart(api)({
      x: current.x - distance * direction,
      rz: current.rz - 5 * direction,
      config,
    });
    if (signal?.aborted) return;
    await asyncStart(api)({ x: current.x, rz: current.rz, config });
  } finally {
    signal?.removeEventListener("abort", cancel);
    setImmediate(api, current);
    await Promise.all(
      api.start({ ...current, immediate: true, config: (key) => configs[key] }),
    );
  }
};
