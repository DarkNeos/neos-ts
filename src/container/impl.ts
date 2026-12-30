import { WebSocketStream } from "@/infra";

import { Context } from "./context";
import type { SessionSource } from "./sessionSource";

export class Container {
  allowSend?: (opcode: number) => boolean;
  public context: Context;
  public conn: WebSocketStream;
  public readonly source: SessionSource;

  // ref: https://yugioh.fandom.com/wiki/Kuriboh
  private enableKuriboh: boolean = false;

  constructor(context: Context, conn: WebSocketStream, source: SessionSource) {
    this.source = source;
    this.context = context;
    this.conn = conn;
  }

  public setEnableKuriboh(value: boolean) {
    this.enableKuriboh = value;
  }

  public getEnableKuriboh(): boolean {
    return this.enableKuriboh;
  }
}
