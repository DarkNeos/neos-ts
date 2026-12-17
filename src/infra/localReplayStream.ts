import type { ygopro } from "@/api/ocgcore/protocol";
import type { ReplayPlaybackInput } from "@/api/ocgcore/replay";
import { resolveGameMessageCardCodes } from "@/api/ocgcore/replayReleasedCards";
import type { ReplayInputSession } from "@/stores/replayPlayback";
import { replayPlayback } from "@/stores/replayStore";

// 复用协议处理函数所需的 Socket 接口，录像中的选卡等响应无需发送到服务器。
class LocalReplaySocket {
  binaryType: BinaryType = "arraybuffer";
  readyState: number = WebSocket.OPEN;
  send(_data: Parameters<WebSocket["send"]>[0]) {
    return undefined;
  }
  close() {
    this.readyState = WebSocket.CLOSED;
  }
}

export class ReplayGameEvent extends MessageEvent<ygopro.StocGameMessage> {
  constructor(
    data: ygopro.StocGameMessage,
    readonly chainSources?: ygopro.CardLocation[],
    readonly shuffleUpdates?: ygopro.StocGameMessage[],
  ) {
    super("message", { data });
  }
}

/** 将文件消息包装为 MessageEvent，播放进度和关闭等待统一交给 ReplayPlayback。 */
export class LocalReplayStream {
  public ws = new LocalReplaySocket() as unknown as WebSocket;
  stream = new ReadableStream();
  private session: ReplayInputSession;
  constructor(
    private readonly input: ReplayPlaybackInput,
    reset: () => void,
  ) {
    this.session = replayPlayback.open(input.frames.length, reset);
  }

  get cancelled() {
    return this.session.isClosed();
  }

  execute(onMessage: (event: MessageEvent) => Promise<void>) {
    const resolve = (message: ygopro.StocGameMessage) =>
      resolveGameMessageCardCodes(message, this.input.resolveCode);
    return this.session.execute((index) => {
      const frame = this.input.frames[index];
      return onMessage(
        new ReplayGameEvent(
          resolve(frame.decode()),
          frame.chainSources,
          frame.decodeShuffleUpdates()?.map(resolve),
        ),
      );
    });
  }

  close() {
    this.ws.close();
    this.session.close();
  }

  isClosed() {
    return this.cancelled;
  }
}
