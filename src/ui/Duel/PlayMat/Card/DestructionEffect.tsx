import { animated, useSpring } from "@react-spring/web";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { subscribe } from "valtio";

import { getCardImgUrl, ygopro } from "@/api";
import { duelAnimation, duelDuration } from "@/infra/duelAnimation";
import { replayPresentation } from "@/infra/replayPresentation";
import type { CardType } from "@/stores";
import { registerDuelDialogReset } from "@/stores/duelDialogs";
import { settingStore } from "@/stores/settingStore";

import { matConfig } from "../css";
import styles from "./destruction.module.scss";
import { outsidePoint } from "./springs/moveToOutside";
import type { MoveOptions, SpringApi, SpringApiProps } from "./springs/types";
import { asyncStart, setImmediate } from "./springs/utils";

// 共用顶点让碎片完整覆盖卡面，保留卡图的连续性。
const shards = [
  "0,0 38,0 43,32 0,23",
  "38,0 100,0 71,28 43,32",
  "100,0 100,40 71,28",
  "0,23 43,32 31,58 0,65",
  "43,32 71,28 66,53 31,58",
  "71,28 100,40 100,69 66,53",
  "0,65 31,58 46,78 0,100",
  "31,58 66,53 72,82 46,78",
  "66,53 100,69 100,100 72,82",
  "0,100 46,78 72,82 62,100",
  "62,100 72,82 100,100",
].map((points) => {
  const vertices = points
    .split(" ")
    .map((point) => point.split(",").map(Number));
  const x =
    vertices.reduce((sum, point) => sum + point[0], 0) / vertices.length;
  const y =
    vertices.reduce((sum, point) => sum + point[1], 0) / vertices.length;
  return {
    clipPath: `polygon(${vertices.map(([x, y]) => `${x}% ${y}%`).join(",")})`,
    x: (x - 50) * 1.6,
    y: (y - 50) * 1.4,
  };
});

interface Destruction {
  stage: "break" | "travel" | "land";
  source: SpringApiProps;
  image: string;
  target?: { x: number; y: number };
  banished: boolean;
}

/** 碎片固定在离场位置，移动轨迹与牌堆数据分离，避免提前显示完整卡片。 */
export function useDestructionEffect() {
  const [effect, setEffect] = useState<Destruction>();
  const [spring, api] = useSpring(() => ({ progress: 0 }));
  const active = useRef<AbortController>();
  useEffect(() => () => active.current?.abort(), []);

  const play = async (
    card: CardType,
    cardApi: SpringApi,
    options: MoveOptions | undefined,
    backSrc: string,
    move: () => Promise<void>,
  ) => {
    const skip = () =>
      document.hidden ||
      replayPresentation.seeking ||
      !settingStore.animation.enabled;
    if (!options?.destruction || skip()) return move();

    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    const stop = () => controller.abort();
    const onSkip = () => {
      if (skip()) stop();
    };
    controller.signal.addEventListener(
      "abort",
      () => {
        api.stop();
        setImmediate(api, { progress: 1 });
      },
      { once: true },
    );
    document.addEventListener("visibilitychange", onSkip);
    const unsubscribe = subscribe(settingStore.animation, onSkip, true);
    const unregister = registerDuelDialogReset(stop);
    const source = { ...cardApi.current[0].get() };
    const faceup = [
      ygopro.CardPosition.FACEUP,
      ygopro.CardPosition.FACEUP_ATTACK,
      ygopro.CardPosition.FACEUP_DEFENSE,
    ].includes(options.destruction.position);
    const info: Destruction = {
      stage: "break",
      source,
      image: faceup && card.code ? getCardImgUrl(card.code) : backSrc,
      target: [ygopro.CardZone.GRAVE, ygopro.CardZone.REMOVED].includes(
        card.location.zone,
      )
        ? outsidePoint(card.location)
        : undefined,
      banished: card.location.zone === ygopro.CardZone.REMOVED,
    };
    const phase = async (stage: Destruction["stage"], duration: number) => {
      if (controller.signal.aborted || skip()) return;
      setImmediate(api, { progress: 0 });
      setEffect({ ...info, stage });
      await asyncStart(api)({
        progress: 1,
        config: { duration: duelDuration(duration), clamp: true },
      });
    };
    try {
      await phase("break", duelAnimation.destroy.break);
      if (info.target && !controller.signal.aborted && !skip()) {
        await Promise.all([
          move(),
          phase("travel", duelAnimation.destroy.travel),
        ]);
        await phase("land", duelAnimation.destroy.land);
      } else {
        // 衍生物消失、额外卡组等去向沿用原有移动规则。
        setEffect(undefined);
        await move();
      }
    } finally {
      setEffect(undefined);
      document.removeEventListener("visibilitychange", onSkip);
      unsubscribe();
      unregister();
      if (active.current === controller) active.current = undefined;
    }
  };

  const hidden = !!effect && effect.stage !== "land";
  if (!effect) return { play, hidden, effect: null };
  const { source, target, stage, image, banished } = effect;
  const point = (progress: number) => {
    const p = Math.max(0, Math.min(1, progress));
    return {
      x: source.x + ((target?.x ?? source.x) - source.x) * p,
      y:
        source.y +
        ((target?.y ?? source.y) - source.y) * p -
        Math.sin(p * Math.PI) * 65,
    };
  };
  return {
    play,
    hidden,
    effect: (
      <div
        className={styles.effect}
        data-testid="duel-destruction"
        data-stage={stage}
        data-destination={banished ? "removed" : target ? "grave" : "other"}
        style={
          {
            "--destroy-color": banished ? "#d9a0ff" : "#a9e7ff",
          } as CSSProperties
        }
        aria-hidden
      >
        {stage === "break" && (
          <div
            className={styles.burst}
            style={{
              width: source.height * matConfig.CARD_RATIO,
              height: source.height,
              left: (-source.height * matConfig.CARD_RATIO) / 2,
              top: -source.height / 2,
              transform: `translate(${source.x}px, ${source.y}px) rotateX(${source.rx}deg) rotateZ(${source.rz}deg)`,
            }}
          >
            {shards.map((shard, i) => (
              <animated.img
                key={i}
                src={image}
                alt=""
                draggable={false}
                className={styles.shard}
                style={{
                  clipPath: shard.clipPath,
                  opacity: spring.progress.to([0, 0.35, 1], [1, 1, 0]),
                  transform: spring.progress.to((p) => {
                    const spread = 1 - (1 - p) ** 3;
                    return `translate(${shard.x * spread}px, ${
                      shard.y * spread
                    }px) rotate(${(i % 2 ? 1 : -1) * spread * 24}deg) scale(${
                      1 - p * 0.25
                    })`;
                  }),
                }}
              />
            ))}
            <animated.div
              className={styles.flash}
              style={{
                opacity: spring.progress.to([0, 0.12, 0.65, 1], [0.3, 1, 0, 0]),
                transform: spring.progress.to((p) => `scale(${0.2 + p * 2.6})`),
              }}
            />
            <animated.div
              className={styles.ring}
              style={{
                opacity: spring.progress.to((p) => 1 - p),
                transform: spring.progress.to((p) => `scale(${0.3 + p * 2})`),
              }}
            />
          </div>
        )}
        {stage === "travel" &&
          Array.from({ length: 9 }, (_, i) => (
            <animated.div
              key={i}
              className={styles.spark}
              style={{
                width: 20 - i * 1.6,
                height: 20 - i * 1.6,
                opacity: spring.progress.to(
                  (p) =>
                    (1 - i / 10) *
                    Math.min(1, p * 12) *
                    Math.min(1, (1 - p) * 12),
                ),
                transform: spring.progress.to((p) => {
                  const { x, y } = point(p - i * 0.025);
                  return `translate(${x}px, ${y}px)`;
                }),
              }}
            />
          ))}
        {stage === "land" && target && (
          <div
            className={styles.landing}
            style={{ transform: `translate(${target.x}px, ${target.y}px)` }}
          >
            <animated.div
              className={styles.ring}
              style={{
                opacity: spring.progress.to((p) => 1 - p),
                transform: spring.progress.to(
                  (p) => `scale(${0.25 + p * 1.1})`,
                ),
              }}
            />
          </div>
        )}
      </div>
    ),
  };
}
