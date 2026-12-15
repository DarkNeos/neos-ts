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
subscribe(settingStore.audio, syncMusicSettings);

export function changeScene(scene: AudioActionType) {
  if (replayPresentation.seeking) return;
  audioManager.changeScene(
    scene,
    settingStore.audio.enableMusicSwitchByEnv ?? false,
  );
}
