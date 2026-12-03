import {
  AudioOutlined,
  RetweetOutlined,
  SoundOutlined,
} from "@ant-design/icons";
import { useTranslation } from "react-i18next";
import { useSnapshot } from "valtio";

import { settingStore } from "@/stores/settingStore";
import { defaultAudioConfig } from "@/stores/settingStore/audio";

import { Level, Toggle } from "./Controls";
import styles from "./index.module.scss";

export const AudioSetting = () => {
  const { audio } = useSnapshot(settingStore);
  const { t } = useTranslation("SystemSettings");
  return (
    <div className={styles.controls}>
      <div className={styles.row}>
        <Toggle
          icon={<SoundOutlined />}
          label={t("TurnOnMusic")}
          checked={!!audio.enableMusic}
          onChange={(enableMusic) =>
            settingStore.saveAudioConfig({ enableMusic })
          }
        />
        <Level
          label={t("MusicVolume")}
          value={audio.musicVolume ?? defaultAudioConfig.musicVolume}
          muted={!audio.enableMusic}
          onChange={(musicVolume) =>
            settingStore.saveAudioConfig({ musicVolume })
          }
        />
      </div>
      <div className={styles.row}>
        <Toggle
          icon={<AudioOutlined />}
          label={t("TurnOnSoundEffects")}
          checked={!!audio.enableSoundEffects}
          onChange={(enableSoundEffects) =>
            settingStore.saveAudioConfig({ enableSoundEffects })
          }
        />
        <Level
          label={t("EffectsVolume")}
          value={
            audio.soundEffectsVolume ?? defaultAudioConfig.soundEffectsVolume
          }
          muted={!audio.enableSoundEffects}
          onChange={(soundEffectsVolume) =>
            settingStore.saveAudioConfig({ soundEffectsVolume })
          }
        />
      </div>
      <div className={styles.row}>
        <Toggle
          icon={<RetweetOutlined />}
          label={t("SwitchMusicAccordingToTheEnvironment")}
          checked={!!audio.enableMusicSwitchByEnv}
          onChange={(enableMusicSwitchByEnv) =>
            settingStore.saveAudioConfig({ enableMusicSwitchByEnv })
          }
        />
      </div>
    </div>
  );
};
