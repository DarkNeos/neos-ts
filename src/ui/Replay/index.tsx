import {
  ArrowLeftOutlined,
  LoadingOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import { useLayoutEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useNavigation } from "react-router-dom";

import {
  downloadReplay,
  MAX_REPLAY_DOWNLOAD_MIB,
  ReplayTooLarge,
  replayUrl,
} from "@/infra/replayUrl";
import { createReplayImport } from "@/service/replayImport";
import { Button } from "@/ui/controls";

import styles from "./index.module.scss";

type Failure = "InvalidLink" | "DownloadFailed" | "PlaybackFailed" | "TooLarge";

export function Component() {
  const { t } = useTranslation("ReplayModal");
  const { search } = useLocation();
  const navigate = useNavigate();
  const leaving = useNavigation().state !== "idle";
  const [failure, setFailure] = useState<Failure>();
  const [progress, setProgress] = useState("");

  // A lazy destination can leave this page mounted while its module loads.
  useLayoutEffect(() => {
    if (leaving) return;
    const url = replayUrl(search);
    if (!url) {
      setFailure("InvalidLink");
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    setFailure(undefined);
    setProgress("");

    async function play(source: URL) {
      let data: ArrayBuffer;
      try {
        data = await downloadReplay(source, signal);
      } catch (error) {
        if (!signal.aborted)
          setFailure(
            error instanceof ReplayTooLarge ? "TooLarge" : "DownloadFailed",
          );
        return;
      }
      if (signal.aborted) return;
      const session = createReplayImport();
      await session.select(data);
      const started = await session.run("play", {
        signal,
        onProgress: setProgress,
      });
      if (signal.aborted) return;
      if (started) navigate("/duel", { replace: true });
      else setFailure("PlaybackFailed");
    }

    void play(url);
    return () => controller.abort();
  }, [search, leaving, navigate]);

  return (
    <div className={styles.page}>
      <section className={styles.panel}>
        <h1>{t("Match:ReplayTitle")}</h1>
        {failure ? (
          <p role="alert">
            <WarningOutlined /> {t(failure, { limit: MAX_REPLAY_DOWNLOAD_MIB })}
          </p>
        ) : (
          <p role="status">
            <LoadingOutlined /> {progress || t("Downloading")}
          </p>
        )}
        <Button
          type="primary"
          icon={<ArrowLeftOutlined />}
          onClick={() => navigate("/match", { replace: true })}
        >
          {t("WaitRoom:ReturnLobby")}
        </Button>
      </section>
    </div>
  );
}
