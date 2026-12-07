import { Modal, type ModalProps } from "antd";
import classNames from "classnames";

import { useConfig } from "@/config";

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
  const { assetsPath } = useConfig();
  return (
    <Modal
      transitionName="neos-dialog"
      maskTransitionName="ant-fade"
      centered
      width={600}
      {...modal}
      rootClassName={classNames(
        styles.root,
        !inPlayRoute() && styles.lobbyRoot,
        rootClassName,
      )}
      className={classNames(styles.dialog, !flush && styles.padded, className)}
      title={
        <div className={styles.banner}>
          <img src={assetsPath + "/neos-emblem.svg"} alt="" />
          <div>{title}</div>
        </div>
      }
    >
      {children}
    </Modal>
  );
}
