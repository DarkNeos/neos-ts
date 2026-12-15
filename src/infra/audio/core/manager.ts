import { AudioActionType } from "../type";
import { NeosAudioContext } from "./context";
import {
  getEffectName,
  getMusicName,
  loadAudio,
  removeAudio,
} from "./resource";

function createContext(volume: number) {
  try {
    return new NeosAudioContext(volume);
  } catch (error) {
    console.warn("Unable to initialize Web Audio", error);
  }
}

async function playResource(context: NeosAudioContext, name: string) {
  try {
    const resource = await loadAudio(name);
    if (!context.closed) await context.play(resource);
  } catch (error) {
    if (context.closed) return;
    console.warn("Unable to play audio", name, error);
    context.close();
    void removeAudio(name);
  }
}

class AudioManager {
  private musicContext?: NeosAudioContext;
  private currentMusicPath?: string;
  private scene?: AudioActionType;
  private musicVolume = 1;
  private musicEnabled = false;

  public changeScene(scene: AudioActionType, followEnvironment: boolean) {
    if (this.scene === scene) return;
    // 首次选曲和静音期间记录场景不受自动切歌开关限制。
    if (this.musicEnabled && this.scene !== undefined && !followEnvironment)
      return;
    this.scene = scene;
    if (this.musicEnabled) void this.playMusic();
  }

  public setMusicEnabled(enabled: boolean) {
    if (this.musicEnabled === enabled) return;
    this.musicEnabled = enabled;
    if (enabled) {
      void this.playMusic();
    } else {
      this.musicContext?.close();
      this.musicContext = undefined;
    }
  }

  public updateMusicVolume(volume: number) {
    this.musicVolume = volume;
    this.musicContext?.updateVolume(volume);
  }

  private async playMusic() {
    if (this.scene === undefined) return;
    this.musicContext?.close();
    const context = createContext(this.musicVolume);
    this.musicContext = context;
    if (!context) return;
    context.once("ended", () => {
      if (this.musicContext === context) void this.playMusic();
    });
    const name = getMusicName(this.scene, this.currentMusicPath);
    await playResource(context, name);
    if (!context.closed) this.currentMusicPath = name;
  }

  public async playEffect(effect: AudioActionType, volume = 1) {
    const context = createContext(volume);
    if (context) await playResource(context, getEffectName(effect));
  }
}

export const audioContextManger = new AudioManager();
