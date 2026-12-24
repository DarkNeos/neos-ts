import { easings } from "@react-spring/web";

import { ygopro } from "@/api";
import { duelAnimation, duelDuration } from "@/infra/duelAnimation";
import { presentationDelay } from "@/infra/presentationDelay";
import { replayPresentation } from "@/infra/replayPresentation";
import { type CardType, matStore } from "@/stores";
import { settingStore } from "@/stores/settingStore";

import { matConfig } from "../../css";
import type { SpringApi } from "./types";
import { asyncStart, setImmediate } from "./utils";

export interface ConfirmOptions {
  spread?: { index: number; count: number };
  signal?: AbortSignal;
  onReturnStart?: () => void;
}

// 牌堆里的卡没有各自的横坐标。按消息顺序铺在所属半场，每组居中。
function stackSpread(
  { index, count }: NonNullable<ConfirmOptions["spread"]>,
  mine: boolean,
) {
  const { BLOCK_WIDTH, BLOCK_HEIGHT_M, CARD_RATIO, COL_GAP } = matConfig;
  const pitch = BLOCK_WIDTH + COL_GAP;
  return {
    x: (index - (count - 1) / 2) * pitch,
    y: (mine ? 1 : -1) * BLOCK_HEIGHT_M * 1.4,
    z: 80,
    rz: mine ? 0 : 180,
    height: (pitch * 0.95) / CARD_RATIO,
  };
}

export const confirm = async (props: {
  card: CardType;
  api: SpringApi;
  options?: ConfirmOptions;
  forActivation?: boolean;
}) => {
  const { card, api, options, forActivation = false } = props;
  const signal = options?.signal;
  if (
    signal?.aborted ||
    document.hidden ||
    replayPresentation.seeking ||
    !settingStore.animation.enabled
  ) {
    // 跳过演出仍需同步公开手牌的最终朝向。
    if (card.location.zone === ygopro.CardZone.HAND && card.code > 0)
      setImmediate(api, { ry: 0 });
    return;
  }

  const current = { ...api.current[0].get() };
  const resting = {
    ...current,
    ry:
      card.location.zone === ygopro.CardZone.HAND && card.code > 0
        ? 0
        : current.ry,
  };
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
  const { HAND, DECK, EXTRA } = ygopro.CardZone;
  const distance = [HAND, DECK, EXTRA].includes(card.location.zone)
    ? current.height * 0.45
    : current.height * 0.12;
  const spread = options?.spread;
  const timing = spread
    ? duelAnimation.confirmSpread
    : forActivation
    ? duelAnimation.reveal
    : duelAnimation.confirm;
  const mine = matStore.isMe(card.location.controller);
  const raised = spread
    ? stackSpread(spread, mine)
    : { y: current.y + (mine ? -1 : 1) * distance, z: current.z + 18 };

  try {
    // 展示期间保持置顶，保留手牌排列的角度，只翻开卡面。
    api.set({ zIndex: 100 });
    // 表侧的墓地等卡片从正面转一周，归位时仍保持正面。
    if (spread && current.ry === 0) api.set({ ry: 360 });
    await asyncStart(api)({
      ...raised,
      ry: 0,
      config: {
        duration: duelDuration(timing.enter),
        clamp: true,
        easing: spread ? easings.easeInOutSine : easings.easeOutCubic,
      },
    });
    if (signal?.aborted) return;
    await presentationDelay(
      timing.hold,
      signal,
      forActivation || spread ? "animation" : "reading",
    );
    if (signal?.aborted) return;
    options?.onReturnStart?.();
    await asyncStart(api)({
      ...resting,
      zIndex: 100,
      config: {
        duration: duelDuration(timing.leave),
        clamp: true,
        easing: easings.easeInOutCubic,
      },
    });
  } finally {
    signal?.removeEventListener("abort", cancel);
    // 同时恢复目标和配置，避免中断后只改配置又重新追向展示位置。
    setImmediate(api, resting);
    await Promise.all(
      api.start({ ...resting, immediate: true, config: (key) => configs[key] }),
    );
  }
};
