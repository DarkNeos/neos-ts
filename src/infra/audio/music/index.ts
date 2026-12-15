import { subscribe } from "valtio";

import { replayPresentation } from "@/infra/replayPresentation";
import { settingStore } from "@/stores/settingStore";
import { defaultAudioConfig } from "@/stores/settingStore/audio";

import { audioManager } from "../core/manager";
import { AudioActionType } from "../type";

function syncMusicSettings() {
  const { enableMusic, musicVolume } = settingStore.audio;
  audioManager.updateMusicVolume(musicVolume ?? defaultAudioConfig.musicVolume);
  audioManager.setMusicEnabled(enableMusic ?? false);
}

syncMusicSettings();
// 即使紧接着重新开启，也要先关闭此前的音频上下文。
subscribe(settingStore.audio, syncMusicSettings, true);

export function changeScene(scene: AudioActionType) {
  if (replayPresentation.seeking) return;
  audioManager.changeScene(
    scene,
    settingStore.audio.enableMusicSwitchByEnv ?? false,
  );
}
