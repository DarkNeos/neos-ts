import { useConfig } from "@/config";
import i18next from "@/infra/i18n";
import { cachedBinary } from "@/infra/resourceCache";
import { getReplaySqlResources } from "@/middleware/sqlite";

import { runReplayWorker } from "./replayWorker";

export async function renderLocalReplay(
  data: ArrayBuffer,
  options: {
    signal?: AbortSignal;
    onProgress?: (text: string) => void;
  } = {},
) {
  const { preReleaseResource } = useConfig();
  const url = import.meta.env.BASE_URL + import.meta.env.NEOS_REPLAY_SCRIPT;
  const scripts = await cachedBinary(url, {
    cacheSlot: "replay-scripts",
    signal: options.signal,
    progress: (progress) =>
      options.onProgress?.(
        i18next.t("ReplayModal:Scripts", {
          percent: Math.round(progress * 100),
        }),
      ),
    validate: (bytes) => {
      const view = new Uint8Array(bytes);
      if (
        view.length > 64 * 1024 * 1024 ||
        view[0] !== 0x50 ||
        view[1] !== 0x4b
      )
        throw new Error(i18next.t("Errors:ScriptArchive"));
    },
  });
  options.onProgress?.(i18next.t("ReplayModal:Core"));
  return runReplayWorker(data, {
    ...options,
    resources: {
      ...getReplaySqlResources(),
      scripts: [scripts],
      preReleaseScriptsUrl: preReleaseResource.scripts,
      preReleaseVersionUrl: preReleaseResource.version,
    },
  });
}
