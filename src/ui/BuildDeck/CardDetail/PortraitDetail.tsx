import { useEffect, useRef } from "react";

import type { DescriptionsProps } from "@/ui/controls";

import { isDismissGesture, isReadingGesture } from "./swipe";
import styles from "./workbench.module.scss";

interface Props {
  artwork: React.ReactNode;
  title: React.ReactNode;
  closeButton: React.ReactNode;
  fields: NonNullable<DescriptionsProps["items"]>;
  effects: NonNullable<DescriptionsProps["items"]>;
  onClose: () => void;
}

export function PortraitDetail({
  artwork,
  title,
  closeButton,
  fields,
  effects,
  onClose,
}: Props) {
  const start = useRef<{ x: number; y: number } | null>(null);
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
      onTouchStart={({ touches }) => {
        start.current =
          touches.length === 1
            ? { x: touches[0].clientX, y: touches[0].clientY }
            : null;
      }}
      onTouchMove={({ touches }) => {
        if (!start.current) return;
        if (
          touches.length !== 1 ||
          isReadingGesture(
            touches[0].clientX - start.current.x,
            touches[0].clientY - start.current.y,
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
        if (
          isDismissGesture(touch.clientX - origin.x, touch.clientY - origin.y)
        ) {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <header className={styles.sheetHeader}>
        {title}
        {closeButton}
      </header>
      <div className={styles.sheetBody}>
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
    </div>
  );
}
