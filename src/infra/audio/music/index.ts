import { subscribe } from "valtio";

import { replayPresentation } from "@/infra/replayPresentation";
import { settingStore } from "@/stores/settingStore";
import { defaultAudioConfig } from "@/stores/settingStore/audio";

import { audioContextManger } from "../core/manager";
import { AudioActionType } from "../type";

function syncMusicSettings() {
  const { enableMusic, musicVolume } = settingStore.audio;
  audioContextManger.updateMusicVolume(
    musicVolume ?? defaultAudioConfig.musicVolume,
  );
  audioContextManger.setMusicEnabled(enableMusic ?? false);
}

syncMusicSettings();
subscribe(settingStore.audio, syncMusicSettings);

export function changeScene(scene: AudioActionType) {
  if (replayPresentation.seeking) return;
  audioContextManger.changeScene(
    scene,
    settingStore.audio.enableMusicSwitchByEnv ?? false,
  );
}
