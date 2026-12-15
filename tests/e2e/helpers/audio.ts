import { expect, type Page } from "@playwright/test";

interface Playback {
  duration: number;
  volume: number;
  state: AudioContextState;
  audible: boolean;
}

declare global {
  interface Window {
    readPlayback: () => Playback[];
  }
}

// Tap the signal after the player's volume control. Leave the real assets,
// Web Audio clock, decoding and connection to the speakers intact.
export async function observeAudio(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("language", "cn");
    const tracks: Array<() => Playback> = [];
    window.readPlayback = () => tracks.map((read) => read());
    const prototype = AudioBufferSourceNode.prototype;
    prototype.connect = new Proxy(prototype.connect, {
      apply(connect, source, args) {
        const result = Reflect.apply(connect, source, args);
        const [output] = args;
        if (output instanceof GainNode && source.buffer) {
          const { duration } = source.buffer;
          const analyser = output.context.createAnalyser();
          analyser.fftSize = 16384;
          output.connect(analyser);
          const data = new Float32Array(analyser.fftSize);
          let audible = false;
          const sample = () => {
            analyser.getFloatTimeDomainData(data);
            audible = data.some((value) => Math.abs(value) > 0.001);
            if (!audible && output.context.state !== "closed")
              requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
          tracks.push(() => ({
            duration,
            volume: Math.round(output.gain.value * 100),
            state: output.context.state,
            audible,
          }));
        }
        return result;
      },
    });
  });
}

export function playback(page: Page) {
  return page.evaluate(() => window.readPlayback());
}

export async function openAudioSettings(page: Page) {
  await page.getByRole("button", { name: "系统设置", exact: true }).click();
  await page.getByRole("tab", { name: "音频设置" }).click();
  await expect(page.getByRole("checkbox", { name: "开启音乐" })).toBeVisible();
}

// Compare decoded durations so a cached second draw is also counted.
// Device sample rates can round the last frame differently.
export async function expectOpeningDraws(page: Page, volume: number) {
  const [draw, phase] = await page.evaluate(async () => {
    const context = new OfflineAudioContext(1, 1, 48000);
    return Promise.all(
      ["draw", "phase"].map(async (name) => {
        const data = await fetch(`/neos-assets/sound/${name}.wav`);
        return (await context.decodeAudioData(await data.arrayBuffer()))
          .duration;
      }),
    );
  });
  const sound = { audible: true, volume };
  await expect
    .poll(async () => {
      const tracks = await playback(page);
      // Ignore later draws even when the AI goes first.
      const firstPhase = tracks.findIndex(
        (track) => Math.abs(track.duration - phase) < 0.001,
      );
      if (firstPhase < 0) return [];
      return tracks
        .slice(0, firstPhase)
        .filter((track) => Math.abs(track.duration - draw) < 0.001);
    })
    .toMatchObject([sound, sound]);
}
