import React from "react";
import { useSnapshot } from "valtio";

import { sendTpResult } from "@/api";
import { getUIContainer } from "@/container/compat";
import { SideStage, sideStore } from "@/stores";
import { Button } from "@/ui/controls";
import { LobbyDialog } from "@/ui/Shared/LobbyDialog";

import styles from "./TpModal.module.scss";

export const TpModal: React.FC = () => {
  const container = getUIContainer();
  const { stage } = useSnapshot(sideStore);

  return (
    <LobbyDialog
      title="选择先后手"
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
          先手
        </Button>
        <Button
          onClick={() => {
            sendTpResult(container.conn, false);
            sideStore.stage = SideStage.TP_SELECTED;
          }}
        >
          后手
        </Button>
      </div>
    </LobbyDialog>
  );
};
