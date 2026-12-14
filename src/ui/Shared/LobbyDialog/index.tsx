import { Modal, type ModalProps } from "antd";
import classNames from "classnames";
import { useLayoutEffect, useState } from "react";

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
  showEmblem = true,
  ...modal
}: ModalProps & { flush?: boolean; showEmblem?: boolean }) {
  const motion = useLobbyMotion();
  const [animateEntry, setAnimateEntry] = useState(motion);
  useLayoutEffect(() => {
    // Once motion stops, re-arm the entrance only after this opening closes.
    if (!motion || !modal.open) setAnimateEntry(motion);
  }, [motion, modal.open]);

  // rc-dialog focuses and restores its own panel. Keep the visual entrance
  // independent of that lifecycle so focus does not wait for animationend.
  const enter =
    animateEntry && motion && modal.open && modal.transitionName === undefined;
  const { assetsPath } = useConfig();
  return (
    <Modal
      centered
      width={600}
      {...modal}
      transitionName={
        motion ? modal.transitionName ?? (modal.open ? "" : "neos-dialog") : ""
      }
      maskTransitionName={motion ? modal.maskTransitionName ?? "ant-fade" : ""}
      rootClassName={classNames(
        styles.root,
        !inPlayRoute() && styles.lobbyRoot,
        rootClassName,
      )}
      className={classNames(
        styles.dialog,
        enter && styles.enter,
        !flush && styles.padded,
        className,
      )}
      title={
        <div className={styles.banner}>
          {showEmblem && <img src={assetsPath + "/neos-emblem.svg"} alt="" />}
          <div>{title}</div>
        </div>
      }
    >
      {children}
    </Modal>
  );
}
