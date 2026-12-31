import { useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { useSnapshot } from "valtio";

import { activeId } from "@/infra/diagnostics";
import { initStore, replayStore, resetUniverse, trainingStore } from "@/stores";
import { connectionStore } from "@/stores/connectionStore";
import { Alert, Button, Space } from "@/ui/controls";
import { endModalStore } from "@/ui/Duel/Message/EndModal";
import { duelRouteState } from "@/ui/Duel/route";
import { initializeApp } from "@/ui/Layout/utils";
import {
  backgroundSession,
  checkSessionConnection,
  disconnectSession,
  resumeDuel,
} from "@/ui/Match/util";
import { CopyCase } from "@/ui/Shared/Diagnostics";

import { SaveReplayButton } from "../SaveReplayButton";
import styles from "./index.module.scss";

const labels = {
  matching: "WaitingForMatch",
  initializing: "PreparingDuel",
  connecting: "Connecting",
  joining: "WaitingForRoom",
  resuming: "ResumingDuel",
};

export const ConnectionStatus = () => {
  const state = useSnapshot(connectionStore);
  const init = useSnapshot(initStore);
  const { isOpen: resultOpen } = useSnapshot(endModalStore);
  const { session: training, savingReplay } = useSnapshot(trainingStore);
  const { t } = useTranslation("BuildDeck");
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const inSession = ["/duel", "/waitroom", "/side"].includes(pathname);
  useEffect(() => {
    let hidden = document.hidden;
    const network = () => checkSessionConnection();
    const background = () => {
      hidden = true;
      backgroundSession();
    };
    const returned = () => {
      checkSessionConnection();
      if (connectionStore.phase === "connected")
        connectionStore.returnedFromBackground = true;
    };
    const visibility = () => {
      if (document.hidden) background();
      else if (hidden) {
        hidden = false;
        returned();
      }
    };
    const pageshow = (event: PageTransitionEvent) => {
      if (event.persisted) returned();
    };
    window.addEventListener("online", network);
    window.addEventListener("offline", network);
    window.addEventListener("focus", network);
    window.addEventListener("pagehide", background);
    window.addEventListener("pageshow", pageshow);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("online", network);
      window.removeEventListener("offline", network);
      window.removeEventListener("focus", network);
      window.removeEventListener("pagehide", background);
      window.removeEventListener("pageshow", pageshow);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  const busy = state.phase in labels;
  const failed = state.phase === "error" || state.phase === "disconnected";
  const resourceError = state.offline || init.errorDismissed ? "" : init.error;
  // A cancelled navigation never mounts the route error boundary.
  const { notice } = useSnapshot(duelRouteState);
  const fieldNotice =
    !inSession &&
    !busy &&
    !failed &&
    !state.offline &&
    !resourceError &&
    notice;
  const visible =
    !state.returningToRoom &&
    !savingReplay &&
    (Boolean(fieldNotice) ||
      busy ||
      failed ||
      state.offline ||
      Boolean(resourceError) ||
      (state.returnedFromBackground && inSession));
  const bannerRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const banner = bannerRef.current;
    if (!banner) return;
    // Portaled toasts and chat notices share the top of the physical viewport.
    const root = document.documentElement.style;
    const update = () =>
      root.setProperty(
        "--connection-notice-bottom",
        `${banner.getBoundingClientRect().bottom}px`,
      );
    update();
    const observer = new ResizeObserver(update);
    observer.observe(banner);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      root.removeProperty("--connection-notice-bottom");
    };
  }, [visible]);
  const diagnosticId = resourceError ? init.diagnosticId : activeId();
  if (!visible) return null;
  const leave = () => {
    // disconnectSession 会清除训练标记，因此先决定失败或取消后的返回位置。
    const destination = trainingStore.session ? "/build" : "/match";
    disconnectSession();
    resetUniverse();
    navigate(destination, { replace: destination === "/build" });
  };
  return createPortal(
    <>
      {inSession &&
        !resultOpen &&
        (failed || state.offline || state.phase === "resuming") && (
          <div className={styles.blocker} data-testid="session-unavailable" />
        )}
      <aside
        ref={bannerRef}
        className={styles.status}
        data-testid="connection-status"
        data-phase={state.phase}
        aria-live="polite"
      >
        <Alert
          type={
            fieldNotice === "Diagnostics:FieldFailed" ||
            failed ||
            state.offline ||
            resourceError
              ? "warning"
              : "info"
          }
          message={
            fieldNotice
              ? t(fieldNotice)
              : state.offline
              ? t("Match:NetworkUnavailable")
              : resourceError
              ? t("Match:ResourceInitFailed", { error: resourceError })
              : busy
              ? t("Match:" + labels[state.phase as keyof typeof labels])
              : state.recovery === "manual"
              ? t("Match:DuelInterrupted")
              : failed
              ? state.message
              : t("Match:BackInDuel")
          }
          action={
            <Space wrap>
              {(failed || state.offline || resourceError) && diagnosticId && (
                <CopyCase id={diagnosticId} />
              )}
              {state.recovery === "manual" && !state.offline && (
                <Button type="primary" onClick={resumeDuel}>
                  {t("Match:ResumeDuel")}
                </Button>
              )}
              {failed && !replayStore.isReplay && <SaveReplayButton />}
              {resourceError && (
                <Button
                  loading={init.loading}
                  onClick={() => void initializeApp().catch(() => undefined)}
                >
                  {t("Match:ReloadResources")}
                </Button>
              )}
              {(busy || failed || (inSession && state.offline)) && (
                <Button onClick={leave}>
                  {training
                    ? t("TrainingReturnToEditor")
                    : busy
                    ? t("Match:CancelConnection")
                    : inSession
                    ? t("WaitRoom:ReturnLobby")
                    : t("Match:BackToRetry")}
                </Button>
              )}
              {(resourceError || (!busy && !failed && !state.offline)) && (
                <Button
                  type="primary"
                  onClick={() => {
                    if (fieldNotice) location.reload();
                    else if (resourceError) initStore.errorDismissed = true;
                    else connectionStore.returnedFromBackground = false;
                  }}
                >
                  {t(fieldNotice ? "Diagnostics:Reload" : "Match:Dismiss")}
                </Button>
              )}
            </Space>
          }
        />
      </aside>
    </>,
    document.body,
  );
};
