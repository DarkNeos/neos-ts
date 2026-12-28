import { MinusOutlined, UpOutlined } from "@ant-design/icons";
import classNames from "classnames";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import i18next from "@/ui/I18N/resources";
import { LobbyDialog } from "@/ui/Shared/LobbyDialog";

import { cancelOnRightClick, isSecondaryClick } from "../../cancelOnRightClick";
import { isTouchDuel } from "../../useDecisionPriority";
import { usePanelBounds } from "../../usePanelBounds";
import styles from "./index.module.scss";

export const NeosModal: React.FC<
  React.ComponentProps<typeof LobbyDialog> & {
    dock?: boolean;
    promptKey?: number;
    movable?: boolean;
    onRightClickCancel?: () => void;
  }
> = ({
  dock = false,
  movable = false,
  promptKey,
  onRightClickCancel,
  ...props
}) => {
  const [mini, setMini] = useState(false);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [surface, setSurface] = useState<HTMLDivElement | null>(null);
  usePanelBounds(dock && props.open ? surface : null, "--duel-prompt-height");
  const drag = useRef<{
    pointerId: number;
    x: number;
    y: number;
  } | null>(null);

  const moveBy = (x: number, y: number) => {
    if (!surface) return;
    const rect = surface.getBoundingClientRect();
    const bounds = document.body.getBoundingClientRect();
    const margin = 8;
    // 弹窗超过窗口高度时，仍保持标题区域可见。
    const dx = Math.max(
      bounds.left + margin - rect.left,
      Math.min(x, bounds.right - margin - rect.right),
    );
    const dy = Math.max(
      bounds.top + margin - rect.top,
      Math.min(
        y,
        bounds.bottom -
          margin -
          rect.top -
          Math.min(rect.height, bounds.height - margin * 2),
      ),
    );
    const zoom =
      Number(getComputedStyle(surface).getPropertyValue("--duel-ui-scale")) ||
      1;
    setOffset((current) => ({
      x: current.x + dx / zoom,
      y: current.y + dy / zoom,
    }));
  };

  useEffect(() => {
    if (!props.open) setMini(false);
    setOffset({ x: 0, y: 0 });
    drag.current = null;
  }, [props.open]);

  useEffect(() => {
    const resetPosition = () => {
      setOffset({ x: 0, y: 0 });
      drag.current = null;
    };
    window.addEventListener("resize", resetPosition);
    window.visualViewport?.addEventListener("resize", resetPosition);
    return () => {
      window.removeEventListener("resize", resetPosition);
      window.visualViewport?.removeEventListener("resize", resetPosition);
    };
  }, []);

  // rc-dialog always sets aria-modal. A touch dock leaves the rest of the
  // duel available, including when rotating into or out of a tablet layout.
  useLayoutEffect(() => {
    if (!dock || !surface || !props.open) return;
    const dialog = surface.closest('[role="dialog"]');
    if (!dialog) return;
    const root = document.documentElement;
    const sync = () =>
      dialog.setAttribute("aria-modal", String(!isTouchDuel()));
    const observer = new MutationObserver(sync);
    observer.observe(root, {
      attributeFilter: ["data-duel-portrait", "data-duel-landscape"],
    });
    sync();
    return () => {
      observer.disconnect();
      dialog.setAttribute("aria-modal", "true");
    };
  }, [dock, surface, props.open]);

  const cancel =
    props.open && !props.cancelButtonProps?.disabled
      ? onRightClickCancel
      : undefined;
  useEffect(() => {
    if (!dock || mini || !cancel || !surface) return;
    // The touch dock lets the board receive pointer events. A mouse on the
    // same device should still cancel a visible request from the field.
    const board = document.querySelector<HTMLElement>(".duel-mat");
    const onBoardContextMenu = (event: MouseEvent) => {
      if (
        !isTouchDuel() ||
        !isSecondaryClick(event) ||
        (event.target instanceof Element &&
          event.target.closest("button, [role=button]")) ||
        getComputedStyle(surface).visibility !== "visible"
      )
        return;
      // main.tsx prevents the browser menu during capture on every route.
      // Handled controls stop propagation, so defaultPrevented is not a guard.
      event.preventDefault();
      cancel();
    };
    board?.addEventListener("contextmenu", onBoardContextMenu);
    return () => board?.removeEventListener("contextmenu", onBoardContextMenu);
  }, [dock, mini, cancel, surface]);

  return (
    <LobbyDialog
      centered
      // 选卡时打开的详情抽屉不应挡住后续点选。
      zIndex={movable ? 1100 : undefined}
      maskClosable={!movable}
      onCancel={() => setMini(!mini)}
      closeIcon={mini ? <UpOutlined /> : <MinusOutlined />}
      style={{ padding: "10px 0" }}
      mask={!mini}
      wrapClassName={classNames({ [styles.wrap]: mini })}
      closable={true}
      {...props}
      rootClassName={classNames(props.rootClassName, {
        "duel-docked": dock && props.open,
        [styles.closingDock]: dock && !props.open,
      })}
      wrapProps={{
        ...props.wrapProps,
        onContextMenu: cancelOnRightClick(cancel),
      }}
      className={classNames(styles.modal, props.className, {
        [styles.mini]: mini,
        [styles.movable]: movable,
      })}
      maskStyle={
        movable
          ? { backgroundColor: "rgba(0, 0, 0, 0.12)", ...props.maskStyle }
          : props.maskStyle
      }
      title={
        movable ? (
          <div
            className={styles["drag-handle"]}
            data-testid="duel-selection-drag-handle"
            role="button"
            tabIndex={0}
            aria-label={i18next.t("Controls:Move")}
            title={i18next.t("Controls:Drag")}
            onDoubleClick={() => setOffset({ x: 0, y: 0 })}
            onKeyDown={(event) => {
              const steps: Record<string, [number, number]> = {
                ArrowLeft: [-16, 0],
                ArrowRight: [16, 0],
                ArrowUp: [0, -16],
                ArrowDown: [0, 16],
              };
              const step = steps[event.key];
              if (step) {
                event.preventDefault();
                moveBy(...step);
              }
            }}
            onPointerDown={(event) => {
              if (mini || event.button !== 0) return;
              // A vertical swipe on the question reads the rest of a long prompt.
              if (
                event.pointerType === "touch" &&
                !(
                  event.target instanceof Element &&
                  event.target.closest("[data-drag-grip]")
                )
              )
                return;
              drag.current = {
                pointerId: event.pointerId,
                x: event.clientX,
                y: event.clientY,
              };
              event.currentTarget.setPointerCapture(event.pointerId);
              event.preventDefault();
            }}
            onPointerMove={(event) => {
              const previous = drag.current;
              if (!previous || previous.pointerId !== event.pointerId) return;
              moveBy(event.clientX - previous.x, event.clientY - previous.y);
              drag.current = {
                pointerId: event.pointerId,
                x: event.clientX,
                y: event.clientY,
              };
            }}
            onPointerUp={(event) => {
              if (event.currentTarget.hasPointerCapture(event.pointerId))
                event.currentTarget.releasePointerCapture(event.pointerId);
              drag.current = null;
            }}
            onPointerCancel={() => {
              drag.current = null;
            }}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
          >
            <span className={styles.grip} data-drag-grip aria-hidden="true">
              ⠿
            </span>
            <span
              key={promptKey}
              className={styles.prompt}
              data-testid="duel-selection-prompt"
            >
              {props.title}
            </span>
          </div>
        ) : (
          props.title
        )
      }
      modalRender={
        movable
          ? (node) => (
              <div
                ref={setSurface}
                data-testid="duel-movable-selection"
                style={{
                  transform: `translate(${mini ? 0 : offset.x}px, ${
                    mini ? 0 : offset.y
                  }px)`,
                }}
              >
                {props.modalRender ? props.modalRender(node) : node}
              </div>
            )
          : props.modalRender
      }
      open={props.open}
    />
  );
};
