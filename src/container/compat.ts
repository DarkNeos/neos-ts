import { WebSocketStream } from "@/infra";
import {
  cardStore,
  chatStore,
  historyStore,
  matStore,
  placeStore,
  roomStore,
  sideStore,
  trainingStore,
} from "@/stores";
import { uiScope } from "@/stores/duelDialogs";
import { uiPresentation } from "@/ui/Duel/presentation";

import { CONTAINERS } from ".";
import { Context } from "./context";
import { Container } from "./impl";
import type { SessionSource } from "./sessionSource";

const UI_KEY = "NEOS_UI";
const GUEST_KEY = "HARNESS_GUEST";
export function registerGuest(conn: WebSocketStream) {
  const guest = new Container(new Context(), conn, "harness-opponent");
  CONTAINERS.set(GUEST_KEY, guest);
  return guest;
}
export function removeGuest(guest: Container) {
  if (CONTAINERS.get(GUEST_KEY) === guest) CONTAINERS.delete(GUEST_KEY);
}
export function isCurrent(container: Container) {
  return (
    CONTAINERS.get(container.context.headless ? GUEST_KEY : UI_KEY) ===
    container
  );
}
export function socketOwner(conn: WebSocketStream) {
  for (const container of CONTAINERS.values())
    if (container.conn === conn) return container;
}

export function initUIContainer(conn: WebSocketStream, source: SessionSource) {
  const context = new Context({
    scope: uiScope,
    presentation: uiPresentation,
    matStore,
    cardStore,
    placeStore,
    roomStore,
    chatStore,
    sideStore,
    historyStore,
    // 连接处理与界面使用同一个训练状态，规则错误能直接显示到页面。
    trainingStore,
  });
  const container = new Container(context, conn, source);

  CONTAINERS.set(UI_KEY, container);
}

export function hasUIConnection(): boolean {
  const container = CONTAINERS.get(UI_KEY);
  return !!container && !container.conn.isClosed();
}

export function currentUIContainer() {
  return CONTAINERS.get(UI_KEY);
}

export function getUIContainer(): Container {
  const container = currentUIContainer();

  if (container) {
    return container;
  } else {
    throw Error("UI Container not initialized !!");
  }
}
