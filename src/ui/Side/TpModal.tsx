import React from "react";
import { useSnapshot } from "valtio";

import { sendTpResult } from "@/api";
import { getUIContainer } from "@/container/compat";
import { SideStage, sideStore } from "@/stores";
import { Button } from "@/ui/controls";
import i18next from "@/ui/I18N/resources";
import { LobbyDialog } from "@/ui/Shared/LobbyDialog";

import styles from "./TpModal.module.scss";

export const TpModal: React.FC = () => {
  const container = getUIContainer();
  const { stage } = useSnapshot(sideStore);

  return (
    <LobbyDialog
      title={i18next.t("WaitRoom:PlsChooseWhoGoesFirst")}
      centered
      open={stage === SideStage.TP_SELECTING}
      footer={null}
      closable={false}
    >
      <div className={styles.container}>
        <Button
          onClick={() => {
            sendTpResult(container.conn, true);
            sideStore.stage = SideStage.TP_SELECTED;
          }}
        >
          {i18next.t("Popover:First")}
        </Button>
        <Button
          onClick={() => {
            sendTpResult(container.conn, false);
            sideStore.stage = SideStage.TP_SELECTED;
          }}
        >
          {i18next.t("Popover:Second")}
        </Button>
      </div>
    </LobbyDialog>
  );
};
