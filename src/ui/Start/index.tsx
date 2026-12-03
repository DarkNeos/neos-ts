import { ArrowRightOutlined, LoadingOutlined } from "@ant-design/icons";
import { useTranslation } from "react-i18next";
import { LoaderFunction, useNavigate } from "react-router-dom";
import { useSnapshot } from "valtio";

import { getSSOSignInUrl } from "@/api";
import { useConfig } from "@/config";
import { AudioActionType, changeScene } from "@/infra/audio";
import { accountStore, initStore } from "@/stores";

import styles from "./index.module.scss";

const { assetsPath } = useConfig();

export const loader: LoaderFunction = () => {
  changeScene(AudioActionType.BGM_MENU);
  return null;
};

export const Component: React.FC = () => {
  const { t } = useTranslation("Start");
  const { user } = useSnapshot(accountStore);
  const { progress } = useSnapshot(initStore.sqlite);
  const navigate = useNavigate();

  return (
    <div className={styles.page}>
      <div className={styles.hero}>
        <div className={styles.art} aria-hidden="true">
          <img
            className={styles.sky}
            src={`${assetsPath}/duel-arena.webp`}
            alt=""
          />
          <div className={styles.ring} />
          <img
            className={styles.neos}
            src={`${assetsPath}/neos-main.webp`}
            alt=""
          />
        </div>
        <div className={styles.intro}>
          <img
            className={styles.wordmark}
            src={`${assetsPath}/neos-logo.svg#ink`}
            alt="NEOS"
          />
          <h1>{t("Title")}</h1>
          <p>{t("Details")}</p>
        </div>
        <div className={styles.dock}>
          <button
            type="button"
            className={styles.enter}
            disabled={progress !== 1}
            aria-busy={progress !== 1}
            onClick={() =>
              user
                ? navigate("/match")
                : location.replace(getSSOSignInUrl(`${location.origin}/match/`))
            }
          >
            {user ? t("StartGame") : t("LoginToGame")}
            {progress === 1 ? (
              <ArrowRightOutlined aria-hidden="true" />
            ) : (
              <span className={styles.progress}>
                <LoadingOutlined aria-hidden="true" />
                {Math.floor(progress * 100)}%
              </span>
            )}
          </button>
          <div className={styles.clients}>
            <span>{t("CompatibleClients")}</span>
            <ul>
              {["YGOPro", "YGOPro2", "YGOMobile", "KoishiPro"].map((client) => (
                <li key={client}>{client}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
Component.displayName = "Start";
