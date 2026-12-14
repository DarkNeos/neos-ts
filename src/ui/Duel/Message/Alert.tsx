import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useSnapshot } from "valtio";

import { sendSurrender } from "@/api";
import { getUIContainer } from "@/container/compat";
import { matStore } from "@/stores";
import { Alert as GameAlert } from "@/ui/controls";

import styles from "./Alert.module.scss";

export const Alert = () => {
  const matSnap = useSnapshot(matStore);
  const unimplemented = matSnap.unimplemented;
  const container = getUIContainer();

  const navigate = useNavigate();

  if (!unimplemented) return null;
  return createPortal(
    <aside className={styles.error}>
      <GameAlert
        message={`Unimplemented message with code=${unimplemented}`}
        description="It seems that there's something unimplemented by Neos. Sincerely apologize for that. Contact use to fix this issue: <ccc@neos.moe>"
        type="error"
        closable
        afterClose={() => {
          // 发送投降信号
          sendSurrender(container.conn);
          navigate("/match");
        }}
      />
    </aside>,
    document.body,
  );
};
