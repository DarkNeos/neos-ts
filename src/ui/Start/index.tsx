import { ArrowRightOutlined } from "@ant-design/icons";
import { useTranslation } from "react-i18next";
import { LoaderFunction, useNavigate } from "react-router-dom";
import { useSnapshot } from "valtio";

import { getSSOSignInUrl } from "@/api";
import { useConfig } from "@/config";
import { AudioActionType, changeScene } from "@/infra/audio";
import { accountStore, initStore } from "@/stores";
import { Loading } from "@/ui/Shared";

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
      <div className={styles.stage}>
        <div className={styles.hero}>
          <div className={styles.art} aria-hidden="true">
            <img
              className={styles.sky}
              src={`${assetsPath}/neos-main-bg.webp`}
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
              src={`${assetsPath}/neos-logo.svg`}
              alt="NEOS"
            />
            <h1>{t("Title")}</h1>
            <p>{t("Details")}</p>
            {progress === 1 ? (
              <button
                type="button"
                className={styles.enter}
                onClick={() =>
                  user
                    ? navigate("/match")
                    : location.replace(
                        getSSOSignInUrl(`${location.origin}/match/`),
                      )
                }
              >
                {user ? t("StartGame") : t("LoginToGame")}
                <ArrowRightOutlined aria-hidden="true" />
              </button>
            ) : (
              <div className={styles.loading} role="status">
                <Loading progress={progress * 100} />
              </div>
            )}
          </div>
        </div>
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
  );
};
Component.displayName = "Start";
