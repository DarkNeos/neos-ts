import { Modal, type ModalProps } from "antd";
import classNames from "classnames";
import { useRef } from "react";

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
  const banner = useRef<HTMLDivElement>(null);
  const { assetsPath } = useConfig();
  return (
    <Modal
      centered
      width={600}
      {...modal}
      transitionName={motion ? modal.transitionName ?? "neos-dialog" : ""}
      maskTransitionName={motion ? modal.maskTransitionName ?? "ant-fade" : ""}
      wrapProps={{
        ...modal.wrapProps,
        onAnimationStart: (event: React.AnimationEvent<HTMLDivElement>) => {
          modal.wrapProps?.onAnimationStart?.(event);
          // rc-dialog records the opener during preparation. Move focus once entry is active.
          const panel = banner.current?.closest('[role="dialog"]');
          if (
            modal.open &&
            panel === event.target &&
            !panel.contains(document.activeElement)
          ) {
            banner.current?.focus({ preventScroll: true });
          }
        },
      }}
      rootClassName={classNames(
        styles.root,
        !inPlayRoute() && styles.lobbyRoot,
        rootClassName,
      )}
      className={classNames(styles.dialog, !flush && styles.padded, className)}
      title={
        <div className={styles.banner} ref={banner} tabIndex={-1}>
          <img src={assetsPath + "/neos-emblem.svg"} alt="" />
          <div>{title}</div>
        </div>
      }
    >
      {children}
    </Modal>
  );
}
