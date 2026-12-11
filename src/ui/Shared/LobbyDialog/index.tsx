import { Modal, type ModalProps } from "antd";
import classNames from "classnames";
import { useCallback, useRef } from "react";

import { useConfig } from "@/config";
import { useLobbyMotion } from "@/hook/useLobbyMotion";

import styles from "./index.module.scss";

/** Pages where the board must stay readable behind a dialog. */
const inPlayRoute = () =>
  /^\/(duel|side|waitroom)(\/|$)/.test(window.location.pathname);

export function LobbyDialog({
  title,
  children,
  className,
  rootClassName,
  flush = false,
  ...modal
}: ModalProps & { flush?: boolean }) {
  const motion = useLobbyMotion();
  const opener = useRef<HTMLElement | null>(null);
  const titleNode = useRef<HTMLDivElement | null>(null);
  const focusTitle = useCallback(
    (title: HTMLDivElement | null) => {
      titleNode.current = title;
      if (!modal.open || !title) return;
      // The portal attaches its container after React assigns child refs.
      queueMicrotask(() => {
        if (titleNode.current !== title || !title.getClientRects().length)
          return;
        const active = document.activeElement;
        if (
          active instanceof HTMLElement &&
          !title.closest('[role="dialog"]')?.contains(active)
        ) {
          opener.current = active;
          title.focus({ preventScroll: true });
        }
      });
    },
    [modal.open],
  );
  const { assetsPath } = useConfig();
  return (
    <Modal
      centered
      width={600}
      {...modal}
      transitionName={motion ? modal.transitionName ?? "neos-dialog" : ""}
      afterClose={() => {
        // The modal may capture focus after the title already owns it.
        const trigger = opener.current;
        opener.current = null;
        if (
          trigger?.isConnected &&
          modal.focusTriggerAfterClose !== false &&
          modal.mask !== false &&
          (document.activeElement === document.body ||
            document.activeElement
              ?.closest('[role="dialog"]')
              ?.contains(titleNode.current))
        ) {
          trigger.focus({ preventScroll: true });
        }
        modal.afterClose?.();
      }}
      maskTransitionName={motion ? modal.maskTransitionName ?? "ant-fade" : ""}
      rootClassName={classNames(
        styles.root,
        !inPlayRoute() && styles.lobbyRoot,
        rootClassName,
      )}
      className={classNames(
        styles.dialog,
        !flush && styles.padded,
        motion &&
          modal.open &&
          (modal.transitionName ?? "neos-dialog") === "neos-dialog" &&
          styles.animateBanner,
        className,
      )}
      title={
        <div className={styles.banner} ref={focusTitle} tabIndex={-1}>
          <img src={assetsPath + "/neos-emblem.svg"} alt="" />
          <div>{title}</div>
        </div>
      }
    >
      {children}
    </Modal>
  );
}
