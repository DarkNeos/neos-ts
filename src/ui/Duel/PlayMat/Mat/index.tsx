import { useEffect, useLayoutEffect, useRef } from "react";
import { useSnapshot } from "valtio";

import { ygopro } from "@/api";
import { cardStore, replayStore } from "@/stores";
import { connectionStore } from "@/stores/connectionStore";
import { fieldInspection } from "@/stores/fieldInspection";

import { AttackDeclaration } from "../AttackDeclaration";
import { Bg } from "../Bg";
import { Card } from "../Card";
import { getExtraDeckStackIndex } from "../Card/springs/moveToDeck";
import { FieldConnections } from "../FieldConnections";
import {
  FieldRelationsProvider,
  useFieldRelations,
} from "../FieldRelationsProvider";
import { FieldControls } from "../Menu";
import { SummonEffect } from "../SummonEffect";
import { ZoneCounts } from "../ZoneCounts";
import styles from "./index.module.scss";

// 后面再改名
export const Mat: React.FC = () => {
  return (
    <section
      className={`${styles.mat} duel-mat`}
      onClick={(event) => {
        if (!(event.target as Element).closest('[data-testid="duel-card"]'))
          fieldInspection.pinned = null;
      }}
    >
      <div className={`${styles.camera} duel-mat-camera`}>
        <div className={`${styles.plane} duel-mat-plane`}>
          <Bg />
          <FieldRelationsProvider>
            <div className={`${styles.container} duel-mat-card-container`}>
              <Cards />
            </div>
            <FieldConnections />
            <AttackDeclaration />
            <SummonEffect />
          </FieldRelationsProvider>
          <FieldControls />
          <ZoneCounts />
        </div>
      </div>
    </section>
  );
};

const Cards: React.FC = () => {
  const { catchingUp, layoutRevision } = useSnapshot(connectionStore);
  const { inner } = useSnapshot(cardStore);
  const { activeCards } = useFieldRelations();
  const { rebuilding, renderPending, revision } = useSnapshot(replayStore);
  useEffect(() => {
    if (!renderPending) return;
    // 两次动画帧等待卡片挂载、初始定位和 spring 的 DOM 写入，随后才完成定位。
    // 传回本次 revision，已取消定位留下的回调不能确认新一轮渲染。
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => replayStore.finishRender(revision));
    });
    return () => cancelAnimationFrame(frame);
  }, [renderPending, revision]);
  // 只在本轮补发后的首次布局直接落位，后续新卡仍正常演出。
  const placedRevision = useRef(0);
  const placeImmediately = layoutRevision !== placedRevision.current;
  useLayoutEffect(() => {
    if (!rebuilding && !catchingUp) placedRevision.current = layoutRevision;
  }, [rebuilding, catchingUp, layoutRevision]);
  if (rebuilding || catchingUp) return null;
  const stackSizes = new Map<string, number>();
  const { DECK, EXTRA, GRAVE, REMOVED, TZONE } = ygopro.CardZone;
  for (const { location } of inner) {
    if (location.is_overlay) continue;
    const key = `${location.controller}-${location.zone}`;
    stackSizes.set(key, (stackSizes.get(key) ?? 0) + 1);
  }
  const length = inner.length;
  return (
    <>
      {Array.from({ length }).map((_, i) => {
        const card = inner[i];
        const { zone, controller, sequence, is_overlay } = card.location;
        const extraStackIndex = getExtraDeckStackIndex(card, inner);
        // 顶部三张保留完整内容，下层用轻量表面绘制连续的牌堆边缘。
        const visible =
          !is_overlay &&
          zone !== TZONE &&
          (![DECK, EXTRA, GRAVE, REMOVED].includes(zone) ||
            (extraStackIndex ?? sequence) >=
              (stackSizes.get(`${controller}-${zone}`) ?? 0) - 3);
        return (
          <Card
            key={`${layoutRevision}-${card.uuid}`}
            card={cardStore.inner[i]}
            placeImmediately={placeImmediately}
            relationActive={activeCards.has(card.uuid)}
            visible={visible}
            extraStackIndex={extraStackIndex}
          />
        );
      })}
    </>
  );
};
