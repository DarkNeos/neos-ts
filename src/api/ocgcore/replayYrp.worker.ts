import type { ReleasedCardCodeMap } from "../releasedCardCodeMap";
import type { ReplayResources, ReplayWorkerResult } from "./replayWorker";
import { parseYrp, yrpDecks } from "./yrp";

interface ReplayWorkerRequest {
  data: ArrayBuffer;
  game: number;
  resources?: ReplayResources;
}

interface ReleasedCodesReply {
  releasedCardCodes: ReleasedCardCodeMap;
}

let pendingReleasedCodes: ((codes: ReleasedCardCodeMap) => void) | undefined;

function requestReleasedCardCodes(): Promise<ReleasedCardCodeMap> {
  return new Promise((resolve) => {
    pendingReleasedCodes = resolve;
    self.postMessage({ requestReleasedCardCodes: true });
  });
}

self.onmessage = async ({
  data: message,
}: MessageEvent<ReplayWorkerRequest | ReleasedCodesReply>) => {
  if ("releasedCardCodes" in message) {
    const resolve = pendingReleasedCodes;
    pendingReleasedCodes = undefined;
    resolve?.(message.releasedCardCodes);
    return;
  }
  try {
    const yrp = parseYrp(message.data, !message.resources);
    const result: ReplayWorkerResult = { decks: yrpDecks(yrp, message.game) };
    if (message.resources) {
      const { renderYrp } = await import("./localReplayEngine");
      const rendered = await renderYrp(
        yrp,
        message.data,
        message.resources,
        (progress) => self.postMessage({ progress }),
        {
          game: message.game,
          loadReleasedCardCodes: requestReleasedCardCodes,
        },
      );
      result.replay = rendered.replay;
      result.decks = rendered.decks;
    }
    self.postMessage(
      { result },
      result.replay ? { transfer: [result.replay] } : undefined,
    );
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : "录像处理失败",
    });
  }
};
