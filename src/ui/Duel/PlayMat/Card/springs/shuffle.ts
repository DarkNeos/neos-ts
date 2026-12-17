import { easings } from "@react-spring/web";

import { duelAnimation, duelDuration } from "@/infra/duelAnimation";
import type { CardType } from "@/stores";
import { settingStore } from "@/stores/settingStore";

import { handShufflePath } from "./handShuffle";
import { handPosition } from "./moveToHand";
import { setShufflePath, type SetShuffleSlot } from "./setShuffle";
import type { SpringApi } from "./types";
import { asyncStart, setImmediate } from "./utils";

export interface ShuffleOptions {
  signal?: AbortSignal;
  setCard?: SetShuffleSlot;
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
  const setCard = options?.setCard;
  const target = setCard?.slots[setCard.index];
  if (document.hidden || !settingStore.animation.enabled) {
    if (target) setImmediate(api, target);
    if (options?.onCovered) {
      options.onCovered();
      setImmediate(api, handPosition(card));
    }
    return;
  }
  const current = { ...api.current[0].get() };
  let resting = target ? { ...current, ...target } : current;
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
    const start = asyncStart(api);
    const stepConfig = (duration: number) => ({
      duration: duelDuration(duration),
      easing: easings.easeInOutSine,
      clamp: true,
    });
    if (setCard) {
      const path = setShufflePath(setCard, current);
      const timing = duelAnimation.setShuffle;
      setImmediate(api, { ry: 180, zIndex: 50 + setCard.index });
      for (const leg of ["gather", "split", "cross", "square"] as const) {
        if (signal?.aborted) return;
        await start({ ...path[leg], config: stepConfig(timing[leg]) });
      }
      if (!signal?.aborted)
        await start({ ...resting, config: stepConfig(timing.spread) });
      return;
    }
    if (options?.onCovered) {
      const path = handShufflePath(current, card.location.sequence);
      const timing = duelAnimation.handShuffle;
      // 手牌的静止朝向由已知卡号决定，可能刚被查询消息更新。
      current.ry = card.code > 0 ? 0 : 180;
      setImmediate(api, { ry: current.ry });
      await start({ ...path.gather, config: stepConfig(timing.gather) });
      if (signal?.aborted) return;
      options.onCovered();
      // 手牌转移后，原坐标可能对应旧的手牌数量和层级。
      resting = { ...current, ...handPosition(card) };
      await start({ ...path.split, config: stepConfig(timing.split) });
      if (signal?.aborted) return;
      await start({ ...path.cross, config: stepConfig(timing.cross) });
      if (signal?.aborted) return;
      await start({ ...resting, config: stepConfig(timing.spread) });
      return;
    }
    const config = {
      duration: duelDuration(duelAnimation.shuffle) / 3,
      easing: easings.easeInOutCubic,
      clamp: true,
    };
    const distance = current.height * 0.3;
    const direction = card.location.sequence % 2 === 0 ? 1 : -1;
    await start({
      x: current.x + distance * direction,
      rz: current.rz + 5 * direction,
      config,
    });
    if (signal?.aborted) return;
    await start({
      x: current.x - distance * direction,
      rz: current.rz - 5 * direction,
      config,
    });
    if (signal?.aborted) return;
    await start({ x: current.x, rz: current.rz, config });
  } finally {
    signal?.removeEventListener("abort", cancel);
    setImmediate(api, resting);
    await Promise.all(
      api.start({ ...resting, immediate: true, config: (key) => configs[key] }),
    );
  }
};
