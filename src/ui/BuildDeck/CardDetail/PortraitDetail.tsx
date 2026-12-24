import { useEffect, useRef, useState } from "react";

import { useLobbyMotion } from "@/hook/useLobbyMotion";
import type { DescriptionsProps } from "@/ui/controls";

import {
  type DismissDirection,
  dismissDirection,
  isReadingGesture,
} from "./swipe";
import styles from "./workbench.module.scss";

interface Props {
  inline: boolean;
  footer?: React.ReactNode;
  artwork: React.ReactNode;
  title: React.ReactNode;
  actions: React.ReactNode;
  fields: NonNullable<DescriptionsProps["items"]>;
  effects: NonNullable<DescriptionsProps["items"]>;
  onClose: () => void;
}

export function PortraitDetail({
  inline,
  footer,
  artwork,
  title,
  actions,
  fields,
  effects,
  onClose,
}: Props) {
  const motion = useLobbyMotion();
  const body = useRef<HTMLDivElement>(null);
  const [exit, setExit] = useState<DismissDirection>();
  useEffect(() => {
    // Disabling animations mid-exit cancels the CSS animation without an end event.
    if (exit && !motion) onClose();
  }, [exit, motion, onClose]);
  const start = useRef<{ x: number; y: number; canPullDown: boolean } | null>(
    null,
  );
  useEffect(() => {
    // The second finger may land on the exposed list and lift before the first moves.
    const cancelOnAdditionalTouch = (event: TouchEvent) => {
      if (event.touches.length > 1) start.current = null;
    };
    document.addEventListener("touchstart", cancelOnAdditionalTouch, {
      capture: true,
      passive: true,
    });
    return () =>
      document.removeEventListener("touchstart", cancelOnAdditionalTouch, true);
  }, []);
  return (
    <div
      className={styles.sheet}
      data-exit={exit}
      onAnimationEnd={(event) => {
        if (exit && event.target === event.currentTarget) onClose();
      }}
      onTouchStart={({ touches, target }) => {
        start.current =
          !exit && touches.length === 1
            ? {
                x: touches[0].clientX,
                y: touches[0].clientY,
                // Long landscape titles scroll independently of the effect.
                canPullDown:
                  !inline &&
                  (body.current?.scrollTop ?? 0) <= 0 &&
                  !(target instanceof Element && target.scrollTop > 0),
              }
            : null;
      }}
      onTouchMove={({ touches }) => {
        if (!start.current) return;
        if (
          touches.length !== 1 ||
          isReadingGesture(
            touches[0].clientX - start.current.x,
            touches[0].clientY - start.current.y,
            start.current.canPullDown,
          )
        ) {
          start.current = null;
        }
      }}
      onTouchCancel={() => (start.current = null)}
      onTouchEnd={(event) => {
        const origin = start.current;
        start.current = null;
        if (!origin || event.touches.length) return;
        const touch = event.changedTouches[0];
        const direction = dismissDirection(
          touch.clientX - origin.x,
          touch.clientY - origin.y,
          origin.canPullDown,
        );
        if (!direction) return;
        if (inline || !motion) {
          onClose();
        } else {
          setExit(direction);
        }
      }}
    >
      <header className={styles.sheetHeader}>
        {title}
        {actions}
      </header>
      <div className={styles.sheetBody} ref={body}>
        <div className={styles.summary}>
          {artwork}
          <dl className={styles.facts}>
            {fields.map(({ key, label, children }) => (
              <div key={key} data-field={key}>
                <dt>{label}</dt>
                <dd>{children}</dd>
              </div>
            ))}
          </dl>
        </div>
        {effects.map(({ key, label, children }) => (
          <section key={key} className={styles.effect}>
            <h3>{label}</h3>
            {children}
          </section>
        ))}
      </div>
      {footer && <footer>{footer}</footer>}
    </div>
  );
}
