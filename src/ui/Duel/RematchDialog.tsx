import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { resetUniverse } from "@/stores";
import { Button } from "@/ui/controls";
import {
  cancelRoomReturn,
  disconnectSession,
  returnToRoom,
  type RoomResult,
} from "@/ui/Match/util";
import { LobbyDialog } from "@/ui/Shared/LobbyDialog";

import styles from "./RematchDialog.module.scss";

export function RematchDialog({ room }: { room: RoomResult }) {
  const { t } = useTranslation("WaitRoom");
  const navigate = useNavigate();
  const [state, setState] = useState<"choice" | "waiting" | "failed">("choice");
  const pending = useRef(false);
  useEffect(
    () => () => {
      if (pending.current) cancelRoomReturn(room);
      pending.current = false;
    },
    [room],
  );

  const leave = () => {
    pending.current = false;
    disconnectSession();
    resetUniverse();
    navigate("/match", { replace: true });
  };
  const join = async () => {
    if (pending.current) return;
    pending.current = true;
    setState("waiting");
    try {
      if ((await returnToRoom(room)) && pending.current) {
        pending.current = false;
        navigate("/waitroom", { replace: true });
      }
    } catch {
      if (pending.current) setState("failed");
    } finally {
      pending.current = false;
    }
  };
  return (
    <div className={styles.backdrop}>
      <LobbyDialog
        open
        title={t("Rematch")}
        maskClosable={false}
        onCancel={leave}
        footer={
          <>
            <Button onClick={leave}>{t("ReturnLobby")}</Button>
            {state === "choice" && (
              <Button type="primary" onClick={join}>
                {t("ReturnRoom")}
              </Button>
            )}
          </>
        }
      >
        <p role="status" data-testid="rematch-status">
          {state === "choice"
            ? t("RematchChoice")
            : state === "failed"
            ? t("RematchFailed")
            : t(room.previous.host ? "Recreating" : "WaitingHost")}
        </p>
      </LobbyDialog>
    </div>
  );
}
