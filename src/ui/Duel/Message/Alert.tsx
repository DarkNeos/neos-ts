import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useSnapshot } from "valtio";

import { sendSurrender } from "@/api";
import { getUIContainer } from "@/container/compat";
import { matStore } from "@/stores";
import { Alert as GameAlert } from "@/ui/controls";

import styles from "./Alert.module.scss";

export const Alert = () => {
  const { t } = useTranslation("Duel");
  const matSnap = useSnapshot(matStore);
  const unimplemented = matSnap.unimplemented;
  const container = getUIContainer();

  const navigate = useNavigate();

  if (!unimplemented) return null;
  return createPortal(
    <aside className={styles.error}>
      <GameAlert
        message={t("UnsupportedMessage", { code: unimplemented })}
        description={t("UnsupportedHelp", { email: "ccc@neos.moe" })}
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
