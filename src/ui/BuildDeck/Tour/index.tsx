import { CloseOutlined } from "@ant-design/icons";
import { isEqual } from "lodash-es";
import { type CSSProperties, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

import { Button } from "@/ui/controls";

import { editDeckStore } from "../store";
import { compactDeckQuery } from "../utils";
import { hasSeenDeckTour, rememberDeckTour } from "./firstVisit";
import styles from "./index.module.scss";
import {
  inLayer,
  intersection,
  panelHeight,
  placeCallout,
  type Rect,
} from "./placement";

export const steps = [
  "Search",
  "Add",
  "Remove",
  "Move",
  "Import",
  "Environment",
  "Filter",
  "Publish",
  "Find",
  "Use",
] as const;
export type Step = (typeof steps)[number];

const find = (selector: string) =>
  document.querySelector<HTMLElement>(selector);
const control = (name: string) => find(`[data-tour="${name}"]`);
const menuItem = (name: string) =>
  find(`.neos-dropdown:not(.neos-dropdown-hidden) [data-tour="${name}"]`);

function targets(step: Step, addingFirstCard: boolean) {
  const query = find('[data-tour="query"] > .neos-input-affix-wrapper');
  const main = find('[data-card-source="main"]:last-child');
  const cardsTab = find('[data-tour="cards"][aria-pressed="false"]');
  const decksTab = find('[data-tour="decks"][aria-pressed="false"]');
  const touch = window.matchMedia(compactDeckQuery).matches;
  // Never point through a card inspector to a control underneath it.
  const dismiss = control("detailClose");
  const removable =
    step === "Remove"
      ? main ?? find("[data-deck-zone] [data-card-code]")
      : main;
  if ((step === "Remove" || step === "Move") && !removable) {
    if (!dismiss)
      return {
        target: cardsTab ?? query,
        instruction: "Empty",
        needsCard: true,
      };
    // An inspector opened from search can fill the empty deck. An inspector
    // left open after removing the last copy should offer Close instead.
    if (addingFirstCard) {
      const plus = find('[data-tour-zone="main"] [data-tour="plus"]');
      return {
        target: plus ?? dismiss,
        instruction: plus ? "Empty" : "CloseInspector",
        hint: !plus && control("limit") ? "AtLimit" : undefined,
        needsCard: true,
      };
    }
    return { target: dismiss, instruction: "CloseInspector" };
  }
  if (dismiss && step !== "Remove" && step !== "Add" && step !== "Move")
    return { target: dismiss, instruction: "CloseInspector" };
  switch (step) {
    case "Search":
      return { target: cardsTab ?? query };
    case "Add": {
      const code = find("[data-tour-card]")?.dataset.tourCard;
      const example = code
        ? find(`[data-card-source="search"][data-card-code="${code}"]`)
        : undefined;
      const plus = control("plus");
      if (dismiss && !plus)
        return {
          target: dismiss,
          hint: control("limit") ? "AtLimit" : undefined,
          instruction: "CloseInspector",
        };
      if (!cardsTab && !plus && !example && find('[data-card-source="search"]'))
        return { target: query, instruction: "AtLimit" };
      return {
        target: plus ?? cardsTab ?? example ?? query,
        hint: !example && !cardsTab && !plus ? "NoCards" : undefined,
        instruction: touch ? "TouchAdd" : "AddHint",
      };
    }
    case "Remove": {
      const minus = find('[data-tour="minus"]:enabled');
      return {
        target: minus ?? dismiss ?? removable,
        instruction:
          dismiss && !minus
            ? "CloseInspector"
            : touch
            ? "TouchRemove"
            : "RemoveHint",
      };
    }
    case "Move": {
      const card = editDeckStore.main.at(-1);
      const blocked =
        card && !editDeckStore.canAdd(card, "side", "main").result;
      if (dismiss) {
        const minus = blocked
          ? find('[data-tour-zone="side"] [data-tour="minus"]:enabled')
          : null;
        return {
          target: minus ?? dismiss,
          instruction: minus ? "MoveBlocked" : "CloseInspector",
        };
      }
      return {
        target: main,
        destination: find('[data-deck-zone="side"]'),
        instruction: blocked ? "MoveBlocked" : undefined,
      };
    }
    case "Import":
      return {
        target: menuItem("file") ?? find('[data-testid="deck-library-add"]'),
      };
    case "Environment":
      // The select menu lives in a portal. Leave space for the active menu
      // or, once closed, the banlist next to the highlighted selector.
      return {
        target: find('[data-testid="deck-environment-select"]'),
        avoid:
          find(".neos-select-dropdown:not(.neos-select-dropdown-hidden)") ??
          find('[data-testid="banlist-select"]'),
      };
    case "Filter":
      return { target: cardsTab ?? control("filter") };
    case "Publish": {
      const actions =
        menuItem("publish") ??
        find('[data-selected="true"] [data-tour="actions"]') ??
        control("actions");
      return {
        target: actions ?? find('[data-testid="deck-library-local"] button'),
        hint: actions ? undefined : "NoLocal",
      };
    }
    case "Find":
    case "Use": {
      const result = find('[data-testid="mdpro-online-deck"]');
      const personalScope = control("mine");
      if (personalScope) return { target: personalScope, hint: "Scope" };
      if (step === "Find") return { target: decksTab ?? query };
      return {
        target: decksTab ?? result ?? query,
        hint: result ? undefined : "NoDecks",
      };
    }
  }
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
  measured: Set<Element>,
) {
  if (!element) return;
  measured.add(element);
  let rect = intersection(
    inLayer(element.getBoundingClientRect(), origin),
    screen,
  );
  for (const parent of [
    element.closest("[data-overlayscrollbars-viewport]"),
    element.closest("[data-native-pinch-zoom]"),
  ]) {
    if (parent) measured.add(parent);
    if (rect && parent)
      rect = intersection(
        rect,
        inLayer(parent.getBoundingClientRect(), origin),
      );
  }
  return rect;
}

interface Layout {
  screen: Rect;
  target?: Rect;
  destination?: Rect;
  hint?: string;
  instruction?: string;
  menu?: Rect;
  paused?: boolean;
}

export function DeckTour({
  step,
  automatic,
  onVisit,
}: {
  step: Step;
  automatic: boolean;
  onVisit: (next?: Step, automatic?: boolean) => void;
}) {
  const { t } = useTranslation("DeckTour");
  const index = steps.indexOf(step);
  const layer = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const focusedStep = useRef<Step>();
  const [layout, setLayout] = useState<Layout>(() => ({ screen: viewport() }));

  useLayoutEffect(() => {
    let current: HTMLElement | null = null;
    let frame = 0;
    let addingFirstCard = false;
    let observed = new Set<Element>();
    const update = () => {
      const screen = viewport();
      const origin = layer.current!.getBoundingClientRect();
      // The initial curtain and route veil are independent of this portal.
      const paused =
        !!find('[data-testid="site-entrance"]') ||
        !!find("[data-tour-step]")?.closest("[inert]") ||
        Array.from(
          document.querySelectorAll('.neos-modal[role="dialog"]'),
        ).some((dialog) => dialog.getClientRects().length);
      // Another tab may have shown the guide while this page was covered.
      // Cancel before scrolling the editor or moving keyboard focus.
      if (!paused && automatic && !focusedStep.current && hasSeenDeckTour()) {
        onVisit(undefined, true);
        return;
      }
      const { target, destination, hint, instruction, needsCard, avoid } =
        targets(step, addingFirstCard);
      addingFirstCard = !!needsCard;
      if (!paused && target && target !== current) {
        current = target;
        if (!target.closest('[role="menu"],[data-testid="deck-card-detail"]')) {
          target.scrollIntoView({ block: "center", inline: "nearest" });
          // The side heading is a drop target too. Scrolling the entire zone
          // into view can hide the source when the Side Deck has several rows.
          destination
            ?.querySelector("h2")
            ?.scrollIntoView({ block: "nearest", inline: "nearest" });
        }
      }
      const measured = new Set<Element>();
      const value = {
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
  }, [step, automatic, onVisit]);

  const { screen, target, destination, paused, hint, instruction, menu } =
    layout;
  const [size, setSize] = useState({ width: 0, height: 0 });
  const visiblePanel = !!size.width && !paused;
  useLayoutEffect(() => {
    // A hidden callout cannot receive focus. Leave focus restoration after a
    // modal to the invoking control unless the player moved to another step.
    if (visiblePanel && focusedStep.current !== step) {
      rememberDeckTour();
      next.current?.focus({ preventScroll: true });
      focusedStep.current = step;
    }
  }, [step, visiblePanel]);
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
        !event.defaultPrevented
      )
        onVisit();
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [onVisit, paused]);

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
            aria-label={t("Close")}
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
            {t("Progress", { current: index + 1, total: steps.length })}
          </span>
          <Button
            type="primary"
            ref={next}
            onClick={() => onVisit(steps[index + 1])}
          >
            {t(index === steps.length - 1 ? "Finish" : "Next")}
          </Button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
