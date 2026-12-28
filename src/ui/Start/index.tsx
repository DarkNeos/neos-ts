import { ArrowRightOutlined } from "@ant-design/icons";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LoaderFunction, useNavigate } from "react-router-dom";

import { useConfig } from "@/config";
import { AudioActionType, changeScene } from "@/infra/audio";
import { classicServers } from "@/service/room/roomCode";
import { LobbyDialog } from "@/ui/Shared/LobbyDialog";

import styles from "./index.module.scss";

const { assetsPath, servers } = useConfig();

export const loader: LoaderFunction = () => {
  changeScene(AudioActionType.BGM_MENU);
  return null;
};

export const Component: React.FC = () => {
  const { t } = useTranslation("Start");
  const navigate = useNavigate();
  const [classicOpen, setClassicOpen] = useState(false);

  return (
    <div className={styles.page}>
      <div className={styles.hero}>
        <div className={styles.art} aria-hidden="true">
          <img
            className={styles.sky}
            src={`${assetsPath}/neos-arrival.webp`}
            alt=""
          />
          <div className={styles.ring} />
        </div>
        <div className={styles.intro}>
          <img
            className={styles.wordmark}
            src={`${assetsPath}/neos-logo.svg`}
            alt={t("Header:Brand")}
          />
          <h1>{t("Title")}</h1>
          <button
            type="button"
            className={styles.enter}
            onClick={() => navigate("/match")}
          >
            {t("StartGame")}
            <ArrowRightOutlined aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles.classic}
            data-testid="start-classic"
            aria-haspopup="dialog"
            onClick={() => setClassicOpen(true)}
          >
            {t("ClassicServers")}
            <ArrowRightOutlined aria-hidden="true" />
          </button>
        </div>
      </div>
      <LobbyDialog
        open={classicOpen}
        title={t("ClassicServers")}
        width={480}
        footer={null}
        onCancel={() => setClassicOpen(false)}
      >
        <div className={styles.choices}>
          {classicServers.map((name) => (
            <button
              key={name}
              type="button"
              data-testid={`classic-${name}`}
              disabled={!servers.some((server) => server.name === name)}
              onClick={() => {
                setClassicOpen(false);
                navigate("/match", { state: { classicServer: name } });
              }}
            >
              <strong>{t(`Classic${name}`)}</strong>
              <span>{t(`Restrictions${name}`)}</span>
              <ArrowRightOutlined aria-hidden="true" />
            </button>
          ))}
        </div>
      </LobbyDialog>
    </div>
  );
};
Component.displayName = "Start";
