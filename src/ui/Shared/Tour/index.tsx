import { CloseOutlined } from "@ant-design/icons";
import { isEqual } from "lodash-es";
import { type CSSProperties, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

import { Button } from "@/ui/controls";

import type { createTourPreference } from "./firstVisit";
import styles from "./index.module.scss";
import {
  inLayer,
  intersection,
  panelHeight,
  placeCallout,
  type Rect,
} from "./placement";

const find = (selector: string) =>
  document.querySelector<HTMLElement>(selector);

function pageBlocked() {
  // The initial curtain and route veil are independent of this portal.
  return (
    !!find('[data-testid="site-entrance"]') ||
    !!find("[data-tour-step]")?.closest("[inert]") ||
    Array.from(document.querySelectorAll('.neos-modal[role="dialog"]')).some(
      (dialog) => dialog.getClientRects().length,
    )
  );
}

function viewport() {
  const view = window.visualViewport;
  const left = view?.offsetLeft ?? 0;
  const top = view?.offsetTop ?? 0;
  return {
    left,
    top,
    right: left + (view?.width ?? innerWidth),
    bottom: top + (view?.height ?? innerHeight),
  };
}

function visible(
  element: HTMLElement | null | undefined,
  screen: Rect,
  origin: Rect,
  measured?: Set<Element>,
) {
  if (!element) return;
  measured?.add(element);
  let rect = intersection(
    inLayer(element.getBoundingClientRect(), origin),
    screen,
  );
  for (const parent of [
    element.closest("[data-overlayscrollbars-viewport]"),
    element.closest("[data-native-pinch-zoom], [data-tour-viewport]"),
  ]) {
    if (parent) measured?.add(parent);
    if (rect && parent)
      rect = intersection(
        rect,
        inLayer(parent.getBoundingClientRect(), origin),
      );
  }
  return rect;
}

function hasVisibleFocus(screen: Rect, origin: Rect, panel: HTMLElement) {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || active === document.body)
    return false;
  if (panel.contains(active)) return true;
  // A clipped button may still be usable even if its center is covered.
  const box = visible(active, screen, origin);
  const cover = inLayer(panel.getBoundingClientRect(), origin);
  return !!box && !isEqual(intersection(box, cover), box);
}

interface Layout {
  screen: Rect;
  revealCount: number;
  target?: Rect;
  destination?: Rect;
  hint?: string;
  instruction?: string;
  menu?: Rect;
  paused?: boolean;
}

interface TourTargets {
  target?: HTMLElement | null;
  destination?: HTMLElement | null;
  avoid?: HTMLElement | null;
  hint?: string;
  instruction?: string;
  reveal?: () => void;
}

interface TourProps<Step extends string> {
  step: Step;
  steps: readonly Step[];
  namespace: string;
  preference: ReturnType<typeof createTourPreference>;
  resolveStep: (step: Step) => () => TourTargets;
  automatic: boolean;
  preservePageFocus?: boolean;
  isMenuOpen?: () => boolean;
  onVisit: (next?: Step, automatic?: boolean) => void;
}

export function Tour<Step extends string>({
  step,
  steps,
  namespace,
  preference,
  resolveStep,
  automatic,
  preservePageFocus = false,
  isMenuOpen,
  onVisit,
}: TourProps<Step>) {
  const { t } = useTranslation(namespace);
  const index = steps.indexOf(step);
  const layer = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const focusedStep = useRef<Step>();
  const [layout, setLayout] = useState<Layout>(() => ({
    screen: viewport(),
    revealCount: 0,
  }));

  useLayoutEffect(() => {
    let current: HTMLElement | null = null;
    let revealCount = 0;
    let frame = 0;
    const targets = resolveStep(step);
    let observed = new Set<Element>();
    const update = () => {
      const screen = viewport();
      const origin = layer.current!.getBoundingClientRect();
      const { target, destination, hint, instruction, reveal, avoid } =
        targets();
      const paused = isMenuOpen?.() || pageBlocked();
      // Another tab may have shown the guide while this page was covered.
      // Cancel before scrolling the page or moving keyboard focus.
      if (
        !paused &&
        automatic &&
        !focusedStep.current &&
        preference.hasSeen()
      ) {
        onVisit(undefined, true);
        return;
      }
      if (!paused && target && target !== current) {
        current = target;
        // A burst of resize events can end at the original viewport size.
        // Track the scroll itself, including one deferred behind a dialog.
        revealCount++;
        if (reveal) reveal();
        else target.scrollIntoView({ block: "center", inline: "nearest" });
      }
      const measured = new Set<Element>();
      const value = {
        revealCount,
        menu: visible(
          avoid ?? target?.closest('[role="menu"]'),
          screen,
          origin,
          measured,
        ),
        instruction,
        screen,
        target: visible(target, screen, origin, measured),
        destination: visible(destination, screen, origin, measured),
        hint,
        paused,
      };
      // Fonts and images can resize an anchor or its clipping viewport
      // without changing the DOM. Only subscribe while it is in use.
      for (const element of observed)
        if (!measured.has(element)) resize.unobserve(element);
      for (const element of measured)
        if (!observed.has(element))
          resize.observe(element, { box: "border-box" });
      observed = measured;
      setLayout((previous) => (isEqual(previous, value) ? previous : value));
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    const resize = new ResizeObserver(schedule);
    update();
    // Results, inspector buttons and portal menus can arrive after this step starts.
    const observer = new MutationObserver((records) => {
      if (records.some((record) => !layer.current?.contains(record.target)))
        schedule();
    });
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: [
        "class",
        "style",
        "data-tour-card",
        "data-tour-zone",
        "data-tour",
        "aria-pressed",
        "disabled",
        "inert",
      ],
    });
    document.addEventListener("scroll", schedule, true);
    document.addEventListener("animationend", schedule, true);
    document.addEventListener("transitionend", schedule, true);
    document.addEventListener("transitioncancel", schedule, true);
    const reflow = () => {
      current = null;
      schedule();
    };
    window.addEventListener("resize", reflow);
    window.visualViewport?.addEventListener("resize", schedule);
    window.visualViewport?.addEventListener("scroll", schedule);
    return () => {
      resize.disconnect();
      observer.disconnect();
      cancelAnimationFrame(frame);
      document.removeEventListener("scroll", schedule, true);
      document.removeEventListener("animationend", schedule, true);
      document.removeEventListener("transitionend", schedule, true);
      document.removeEventListener("transitioncancel", schedule, true);
      window.removeEventListener("resize", reflow);
      window.visualViewport?.removeEventListener("resize", schedule);
      window.visualViewport?.removeEventListener("scroll", schedule);
    };
  }, [step, automatic, onVisit, preference, resolveStep, isMenuOpen]);

  const { screen, target, destination, paused, hint, instruction, menu } =
    layout;
  const [size, setSize] = useState({ width: 0, height: 0 });
  const visiblePanel = !!size.width && !paused;
  const checkedReveal = useRef(0);
  useLayoutEffect(() => {
    if (!visiblePanel) return;
    const starting = focusedStep.current !== step;
    if (!starting && checkedReveal.current === layout.revealCount) return;
    // Wait for the ResizeObserver to place the callout with its new size.
    const element = panel.current!;
    if (
      element.offsetWidth !== size.width ||
      element.offsetHeight !== size.height
    )
      return;
    checkedReveal.current = layout.revealCount;
    if (starting) {
      preference.remember();
      focusedStep.current = step;
    } else if (!preservePageFocus || document.activeElement === document.body)
      return;
    // Revealing the target at startup or after a resize can hide a mode.
    if (
      !preservePageFocus ||
      (starting && !automatic) ||
      !hasVisibleFocus(screen, layer.current!.getBoundingClientRect(), element)
    )
      next.current?.focus({ preventScroll: true });
  }, [
    step,
    visiblePanel,
    preference,
    automatic,
    preservePageFocus,
    screen,
    layout.revealCount,
    size,
  ]);
  useLayoutEffect(() => {
    const element = panel.current!;
    const resize = new ResizeObserver(() => {
      setSize({ width: element.offsetWidth, height: element.offsetHeight });
    });
    resize.observe(element);
    return () => resize.disconnect();
  }, []);
  useLayoutEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !event.isComposing &&
        !paused &&
        !event.defaultPrevented &&
        // A dialog may have opened since the last animation frame.
        !isMenuOpen?.() &&
        !pageBlocked()
      )
        onVisit();
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [onVisit, paused, isMenuOpen]);

  const width = Math.min(324, screen.right - screen.left - 24);
  // On a short screen keep the indicated item tappable even when the whole menu cannot fit.
  const anchor = target ?? menu;
  const avoid = destination ?? (target ? menu : undefined);
  const maxHeight = panelHeight(screen, width, anchor, avoid);
  const { left, top, arrow } = placeCallout(screen, size, anchor, avoid);
  // Keep the fixed origin measurable while a dialog pans Safari's viewport.
  return createPortal(
    <div
      ref={layer}
      className={styles.layer}
      style={{ visibility: paused ? "hidden" : undefined }}
    >
      {[target, destination].map(
        (box, i) =>
          box && (
            <div
              key={i}
              className={styles.highlight}
              aria-hidden
              data-testid="tour-highlight"
              data-destination={i === 1}
              style={{
                left: box.left - 3,
                top: box.top - 3,
                width: box.right - box.left + 6,
                height: box.bottom - box.top + 6,
              }}
            />
          ),
      )}
      <div
        className={styles.callout}
        data-compact={screen.bottom - screen.top < 450 || maxHeight < 160}
        data-tight={maxHeight < 118}
        role="dialog"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        ref={panel}
        style={{
          left,
          top,
          width,
          maxHeight,
          visibility: size.width ? undefined : "hidden",
        }}
      >
        {arrow && (
          <span
            className={styles.arrow}
            data-edge={arrow.edge}
            style={{ "--offset": `${arrow.offset}px` } as CSSProperties}
          />
        )}
        <header>
          <h2 id="tour-title">{t(step)}</h2>
          <Button
            type="text"
            icon={<CloseOutlined />}
            aria-label={t("Tour:Close")}
            onClick={() => onVisit()}
          />
        </header>
        <p
          key={`${step}-${hint}-${instruction}`}
          id="tour-body"
          aria-live="polite"
        >
          {hint && `${t(hint).trimEnd()} `}
          {t(instruction ?? `${step}Hint`)}
        </p>
        <footer>
          <span aria-live="polite">
            {t("Tour:Progress", { current: index + 1, total: steps.length })}
          </span>
          <Button
            type="primary"
            ref={next}
            onClick={() => onVisit(steps[index + 1])}
          >
            {t(index === steps.length - 1 ? "Tour:Finish" : "Tour:Next")}
          </Button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
