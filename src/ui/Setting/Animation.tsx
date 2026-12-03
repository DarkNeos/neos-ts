import { PlayCircleOutlined } from "@ant-design/icons";
import { useTranslation } from "react-i18next";
import { useSnapshot } from "valtio";

import { settingStore } from "@/stores/settingStore";

import { Level, Toggle } from "./Controls";
import styles from "./index.module.scss";

export const AnimationSetting = () => {
  const { animation } = useSnapshot(settingStore);
  const { t } = useTranslation("SystemSettings");
  return (
    <div className={styles.row}>
      <Toggle
        icon={<PlayCircleOutlined />}
        label={t("EnableAnimations")}
        checked={animation.enabled}
        testId="animation-enabled"
        onChange={(enabled) => settingStore.saveAnimationConfig({ enabled })}
      />
      <Level
        label={t("AnimationSpeed")}
        value={animation.speed}
        disabled={!animation.enabled}
        onChange={(speed) => settingStore.saveAnimationConfig({ speed })}
      />
    </div>
  );
};
