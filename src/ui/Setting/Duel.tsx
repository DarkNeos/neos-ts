import { DashboardOutlined, PictureOutlined } from "@ant-design/icons";
import { useTranslation } from "react-i18next";
import { useSnapshot } from "valtio";

import { ChainSetting } from "@/stores/matStore/types";
import { settingStore } from "@/stores/settingStore";
import { Select } from "@/ui/controls";

import { Toggle } from "./Controls";
import styles from "./index.module.scss";

export const DuelSetting = () => {
  const { duel } = useSnapshot(settingStore);
  const { t } = useTranslation("SystemSettings");
  return (
    <div className={styles.controls}>
      <div className={styles.row}>
        <label htmlFor="neos-initial-chain" className={styles.fieldLabel}>
          {t("InitialChain")}
        </label>
        <Select
          id="neos-initial-chain"
          aria-label={t("InitialChain")}
          data-testid="initial-chain-setting"
          value={duel.initialChain}
          onChange={(initialChain) =>
            settingStore.saveDuelConfig({ initialChain })
          }
          options={[
            { value: ChainSetting.CHAIN_SMART, label: t("ChainSmart") },
            { value: ChainSetting.CHAIN_ALL, label: t("ChainAll") },
            { value: ChainSetting.CHAIN_AVAILABLE, label: t("ChainAvailable") },
            { value: ChainSetting.CHAIN_IGNORE, label: t("ChainIgnore") },
          ]}
        />
        <p className={styles.hint}>{t("ChainHint")}</p>
      </div>
      <div className={styles.row}>
        <Toggle
          icon={<PictureOutlined />}
          label={t("FieldArtwork")}
          checked={duel.fieldArtwork}
          onChange={(fieldArtwork) =>
            settingStore.saveDuelConfig({ fieldArtwork })
          }
        />
      </div>
      <div className={styles.row}>
        <Toggle
          icon={<DashboardOutlined />}
          label={t("ShowFps")}
          checked={duel.showFps}
          onChange={(showFps) => settingStore.saveDuelConfig({ showFps })}
        />
      </div>
    </div>
  );
};
