import i18next from "./i18n.ts";

export type SocketState = "open" | "closed" | "error";

/** 允许域名、端口和路径，默认使用 WSS，与 HTTPS 页面要求保持一致。 */
export function normalizeWebSocketAddress(address: string): string {
  const value = address.trim();
  if (!value) throw new Error(i18next.t("Errors:EnterAddress"));
  if (/\s|\\/.test(value) || value.startsWith("/"))
    throw new Error(i18next.t("Errors:InvalidAddress"));
  let url: URL;
  try {
    url = new URL(value.includes("://") ? value : `wss://${value}`);
  } catch {
    throw new Error(i18next.t("Errors:Port"));
  }
  if (url.protocol === "ws:") throw new Error(i18next.t("Errors:Secure"));
  if (url.protocol !== "wss:") throw new Error(i18next.t("Errors:Protocol"));
  if (
    !url.hostname ||
    (!url.hostname.startsWith("[") &&
      !/^[a-z\d](?:[a-z\d-]*[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]*[a-z\d])?)*\.?$/i.test(
        url.hostname,
      )) ||
    url.port === "0" ||
    url.username ||
    url.password ||
    url.hash
  )
    throw new Error(i18next.t("Errors:Domain"));
  return url.href;
}

/** 按序消费协议消息；服务器正常关闭时处理已收消息，主动关闭或出错时停止。 */
export class WebSocketStream {
  public ws: WebSocket;
  stream: ReadableStream<MessageEvent>;
  readonly opened: Promise<void>;
  // 主动取消与服务器断线分别处理，避免退出页面后仍执行已排队的对局操作。
  private deliberateClose = false;

  get cancelled() {
    return this.deliberateClose;
  }

  constructor(
    ip: string,
    onWsOpen?: (conn: WebSocketStream, ev: Event) => any,
    onState?: (
      state: SocketState,
      message?: string,
      kind?: "ws_timeout" | "dispatch_error",
    ) => void,
    onReceive?: (event: MessageEvent) => MessageEvent | undefined,
  ) {
    this.ws = new WebSocket(normalizeWebSocketAddress(ip));
    this.ws.binaryType = "arraybuffer";
    const ws = this.ws;
    let resolveOpen: () => void;
    let rejectOpen: (reason: Error) => void;
    let settled = false;
    this.opened = new Promise<void>((resolve, reject) => {
      resolveOpen = resolve;
      rejectOpen = reject;
    });
    // 调用方可能先初始化容器，再等待连接，提前捕获可避免未处理拒绝。
    void this.opened.catch(() => undefined);
    const failOpen = (message: string) => {
      if (!settled) {
        settled = true;
        rejectOpen(new Error(message));
      }
    };
    const timeout = setTimeout(() => {
      const message = i18next.t("Match:ConnectionTimeout");
      failOpen(message);
      onState?.("error", message, "ws_timeout");
      this.close();
    }, 15_000);
    this.stream = new ReadableStream<MessageEvent>({
      start: (controller) => {
        ws.onopen = (event) => {
          clearTimeout(timeout);
          if (this.deliberateClose) {
            ws.close();
            return;
          }
          try {
            onWsOpen?.(this, event);
            settled = true;
            resolveOpen();
            onState?.("open");
          } catch (error) {
            const message =
              error instanceof Error
                ? error.message
                : i18next.t("Match:JoiningFailed");
            failOpen(message);
            onState?.("error", message, "dispatch_error");
            this.close();
          }
        };
        ws.onmessage = (event) => {
          if (this.deliberateClose) return;
          try {
            // 录像保存等接收工作不等待动画或结算弹窗。
            const received = onReceive ? onReceive(event) : event;
            if (received) controller.enqueue(received);
          } catch (error) {
            onState?.(
              "error",
              error instanceof Error
                ? error.message
                : i18next.t("Match:ReceiveFailed"),
              "dispatch_error",
            );
            this.close();
          }
        };
        ws.onerror = () => {
          clearTimeout(timeout);
          const message = i18next.t("Match:CannotReachServer");
          failOpen(message);
          // The session may have received a result that still needs dispatch.
          // Close the transport and let its owner decide whether to cancel the queue.
          if (!this.deliberateClose) onState?.("error", message);
          if (!onState) this.close();
          else if (!this.deliberateClose) ws.close();
        };
        ws.onclose = () => {
          clearTimeout(timeout);
          failOpen(i18next.t("Match:ConnectionClosed"));
          controller.close();
          if (!this.deliberateClose)
            onState?.("closed", i18next.t("Match:ConnectionLost"));
        };
      },
    });
  }

  async execute(onMessage: (event: MessageEvent) => Promise<void>) {
    const reader = this.stream.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done || this.deliberateClose) return;
        await onMessage(value);
      }
    } finally {
      reader.releaseLock();
    }
  }

  close() {
    this.deliberateClose = true;
    this.ws.close();
  }

  isClosed(): boolean {
    return (
      this.ws.readyState === WebSocket.CLOSED ||
      this.ws.readyState === WebSocket.CLOSING
    );
  }
}
