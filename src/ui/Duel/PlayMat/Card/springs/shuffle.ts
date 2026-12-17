import { easings } from "@react-spring/web";

import { duelAnimation, duelDuration } from "@/infra/duelAnimation";
import type { CardType } from "@/stores";
import { settingStore } from "@/stores/settingStore";

import { deckShufflePath } from "./deckShuffle";
import { handShufflePath } from "./handShuffle";
import { handPosition } from "./moveToHand";
import type { SpringApi } from "./types";
import { asyncStart, setImmediate } from "./utils";

export interface ShuffleOptions {
  signal?: AbortSignal;
  deckSize?: number;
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
      setImmediate(api, handPosition(card));
    }
    return;
  }
  const current = { ...api.current[0].get() };
  let resting = current;
  const configs = Object.fromEntries(
    Object.entries(api.current[0].springs).map(([key, spring]) => [
      key,
      { ...spring.animation.config },
    ]),
  );
  const cancel = () => {
    api.stop();
    setImmediate(api, resting);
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
      // 手牌转移后，原坐标可能对应旧的手牌数量和层级。
      resting = { ...current, ...handPosition(card) };
      await start({ ...path.split, config: config(timing.split) });
      if (signal?.aborted) return;
      await start({ ...path.cross, config: config(timing.cross) });
      if (signal?.aborted) return;
      await start({ ...resting, config: config(timing.spread) });
      return;
    }
    if (!options?.deckSize) return;
    const path = deckShufflePath(
      current,
      card.location.sequence,
      options.deckSize,
    );
    const timing = duelAnimation.deckShuffle;
    const start = asyncStart(api);
    setImmediate(api, { ry: 180 });
    for (const phase of ["split", "pass", "cross"] as const) {
      await start({
        ...path[phase],
        config: {
          duration: duelDuration(timing[phase]),
          easing: easings.easeInOutSine,
        },
      });
      if (signal?.aborted) return;
    }
    await start({
      x: current.x,
      y: current.y,
      rz: current.rz,
      config: {
        duration: duelDuration(timing.close),
        easing: (t) =>
          easings.easeInOutSine(Math.max(0, t - path.delay) / (1 - path.delay)),
      },
    });
  } finally {
    signal?.removeEventListener("abort", cancel);
    setImmediate(api, resting);
    await Promise.all(
      api.start({ ...resting, immediate: true, config: (key) => configs[key] }),
    );
  }
};
