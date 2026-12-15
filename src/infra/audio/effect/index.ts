import { subscribe } from "valtio";

import { replayPresentation } from "@/infra/replayPresentation";
import { settingStore } from "@/stores/settingStore";
import { defaultAudioConfig } from "@/stores/settingStore/audio";

import { audioManager } from "../core/manager";
import { AudioActionType } from "../type";

const effectVolume = () =>
  settingStore.audio.soundEffectsVolume ??
  defaultAudioConfig.soundEffectsVolume;

subscribe(
  settingStore.audio,
  () => {
    audioManager.updateEffects(
      settingStore.audio.enableSoundEffects ?? false,
      effectVolume(),
    );
  },
  true,
);

export function playEffect(effect: AudioActionType) {
  if (replayPresentation.seeking || !settingStore.audio.enableSoundEffects)
    return;
  return audioManager.playEffect(effect, effectVolume());
}
