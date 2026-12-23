import classNames from "classnames";
import React, { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useSnapshot } from "valtio";

import { descriptionHintText } from "@/api/duelHints";
import { duelAnimation, presentationDuration } from "@/infra/duelAnimation";
import { isRebuilding } from "@/infra/replayPresentation";
import { isMe, matStore, replayStore, roomStore } from "@/stores";
import { connectionStore } from "@/stores/connectionStore";
import { remainingTime } from "@/stores/matStore/clock";
import { settingStore } from "@/stores/settingStore";
import i18next from "@/ui/I18N/resources";

import { usePanelBounds } from "../../usePanelBounds";
import styles from "./index.module.scss";
import { useClockNow } from "./useClockNow";

export const LifeBar: React.FC = () => {
  const [players, setPlayers] = useState<HTMLDivElement | null>(null);
  usePanelBounds(players, "--duel-player-edge");
  const snapInitInfo = useSnapshot(matStore.initInfo);
  const snapPlayer = useSnapshot(roomStore);
  const { isReplay } = useSnapshot(replayStore);
  const view = useSnapshot(matStore);
  const { currentPlayer, playerHints } = view;
  const me = isMe(0, view) ? 0 : 1;

  const clock = useSnapshot(matStore.timeLimits);
  const myClockActive =
    clock.activePlayer !== null && isMe(clock.activePlayer, view);
  const opClockActive =
    clock.activePlayer !== null && !isMe(clock.activePlayer, view);
  const unlimited = snapPlayer.timeLimit === 0 && clock.limit === 0;
  const now = useClockNow(
    myClockActive ? clock.me : clock.op,
    clock.receivedAt,
    clock.activePlayer !== null && !isReplay && !unlimited,
  );
  const myTimeLimit = myClockActive
    ? remainingTime(clock.me, clock.receivedAt, now)
    : clock.me >= 0
    ? clock.me
    : snapPlayer.timeLimit ?? -1;
  const opTimeLimit = opClockActive
    ? remainingTime(clock.op, clock.receivedAt, now)
    : clock.op >= 0
    ? clock.op
    : snapPlayer.timeLimit ?? -1;

  return createPortal(
    <div ref={setPlayers} className={styles.container}>
      <LifeBarItem
        active={!isMe(currentPlayer, view)}
        name={snapPlayer.getOpPlayer()?.name ?? "?"}
        life={snapInitInfo.op.life}
        timeLimit={opTimeLimit}
        clockActive={opClockActive}
        totalTime={Math.max(clock.limit, snapPlayer.timeLimit ?? 0)}
        unlimited={unlimited}
        isReplay={isReplay}
        isMe={false}
        hints={playerHints[1 - me] ?? {}}
      />
      <LifeBarItem
        active={isMe(currentPlayer, view)}
        name={snapPlayer.getMePlayer()?.name ?? "?"}
        life={snapInitInfo.me.life}
        timeLimit={myTimeLimit}
        clockActive={myClockActive}
        totalTime={Math.max(clock.limit, snapPlayer.timeLimit ?? 0)}
        unlimited={unlimited}
        isReplay={isReplay}
        isMe={true}
        hints={playerHints[me] ?? {}}
      />
    </div>,
    document.body,
  );
};

const LifeBarItem: React.FC<{
  active: boolean;
  name: string;
  life: number;
  timeLimit: number;
  clockActive: boolean;
  totalTime: number;
  isMe: boolean;
  unlimited: boolean;
  isReplay: boolean;
  hints: Readonly<Record<number, number>>;
}> = ({
  active,
  name,
  life,
  timeLimit,
  clockActive,
  totalTime,
  isMe,
  unlimited,
  isReplay,
  hints,
}) => {
  const [player, setPlayer] = useState<HTMLDivElement | null>(null);
  usePanelBounds(player, isMe ? "--duel-me-height" : "--duel-op-height");
  const animatedLife = useAnimatedLifeNumber(life);
  const mm = Math.floor(timeLimit / 60);
  const ss = timeLimit % 60;
  const timeText =
    timeLimit < 0
      ? "--:--"
      : `${mm < 10 ? "0" + mm : mm}:${ss < 10 ? "0" + ss : ss}`;
  return (
    <div
      ref={setPlayer}
      data-testid="duel-player-life"
      data-player={isMe ? "me" : "op"}
      data-life={life}
      className={styles.player}
    >
      <div
        className={classNames(styles["life-bar"], {
          "life-bar-activated": active,
        })}
      >
        <div className={styles.name} title={name}>
          {name}
        </div>
        {Object.keys(hints).length > 0 && (
          <div className={styles.hints} data-testid="duel-player-hints">
            {Object.keys(hints).map((value) => (
              <span key={value} data-testid="duel-player-hint">
                {descriptionHintText(Number(value))}
              </span>
            ))}
          </div>
        )}
        <div
          className={styles.life}
          data-testid="duel-player-life-value"
          data-player={isMe ? "me" : "op"}
          data-target-life={life}
        >
          {animatedLife}
        </div>
        {!isReplay && !unlimited && timeLimit >= 0 && (
          <span className={styles.clock} aria-hidden="true">
            {timeText}
          </span>
        )}
      </div>
      <div
        className={styles["timer-container"]}
        data-testid="duel-player-timer"
        data-player={isMe ? "me" : "op"}
        data-active={clockActive}
      >
        <div
          className={styles["timer-track"]}
          role="progressbar"
          aria-label={i18next.t("Duel:Remaining", {
            side: i18next.t(isMe ? "Menu:HistoryOwn" : "Menu:HistoryOther"),
          })}
          aria-valuemin={0}
          aria-valuemax={totalTime || undefined}
          aria-valuenow={
            !isReplay && !unlimited && timeLimit >= 0 ? timeLimit : undefined
          }
          aria-valuetext={
            isReplay
              ? i18next.t("Duel:Untimed")
              : unlimited
              ? i18next.t("Duel:Unlimited")
              : timeLimit < 0
              ? i18next.t("Duel:Unsynced")
              : timeText
          }
        >
          <div
            style={{
              width: `${
                !isReplay && !unlimited && totalTime > 0 && timeLimit >= 0
                  ? Math.min(100, Math.max(0, (timeLimit / totalTime) * 100))
                  : 0
              }%`,
            }}
          />
        </div>
      </div>
    </div>
  );
};

const useAnimatedLifeNumber = (life: number) => {
  const { enabled, speed } = useSnapshot(settingStore.animation);
  const [displayLife, setDisplayLife] = useState(life);
  const displayLifeRef = React.useRef(life);

  const { layoutRevision } = useSnapshot(connectionStore);
  const appliedRevision = React.useRef(layoutRevision);
  useLayoutEffect(() => {
    const caughtUp = appliedRevision.current !== layoutRevision;
    appliedRevision.current = layoutRevision;
    const from = displayLifeRef.current;
    const to = life;

    if (from === to) return;
    if (caughtUp || document.hidden || !enabled || isRebuilding()) {
      displayLifeRef.current = to;
      setDisplayLife(to);
      return;
    }

    let frame = 0;
    const finish = () => {
      cancelAnimationFrame(frame);
      displayLifeRef.current = to;
      setDisplayLife(to);
    };
    const finishWhenHidden = () => {
      if (document.hidden) finish();
    };
    const start = performance.now();
    const duration = presentationDuration(duelAnimation.life.roll);
    const animate = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const easedProgress = 1 - Math.pow(1 - progress, 3);
      const next = Math.round(from + (to - from) * easedProgress);

      displayLifeRef.current = next;
      setDisplayLife(next);

      if (progress < 1) {
        frame = requestAnimationFrame(animate);
      }
    };

    frame = requestAnimationFrame(animate);
    document.addEventListener("visibilitychange", finishWhenHidden);

    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", finishWhenHidden);
    };
  }, [life, enabled, speed, layoutRevision]);

  return displayLife;
};
