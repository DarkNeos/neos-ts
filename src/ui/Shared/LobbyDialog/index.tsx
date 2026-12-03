import { Modal, type ModalProps } from "antd";
import classNames from "classnames";

import { useConfig } from "@/config";

import styles from "./index.module.scss";

export function LobbyDialog({
  title,
  children,
  className,
  flush = false,
  ...modal
}: ModalProps & { flush?: boolean }) {
  const { assetsPath } = useConfig();
  return (
    <Modal
      transitionName="ant-fade"
      centered
      width={600}
      {...modal}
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
