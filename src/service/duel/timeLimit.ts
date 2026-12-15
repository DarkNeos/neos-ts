import { sendTimeConfirm, ygopro } from "@/api";
import { Container } from "@/container";

export default function handleTimeLimit(
  container: Container,
  timeLimit: ygopro.StocTimeLimit,
) {
  // A normal close still drains pending packets, but its clock is stopped.
  if (container.conn.isClosed()) return;
  const context = container.context;
  context.matStore.timeLimits.set(timeLimit.player, timeLimit.left_time);
  if (
    context.matStore.isMe(timeLimit.player) &&
    (context.roomStore.mode !== 2 ||
      (context.roomStore.localSeat !== undefined &&
        context.roomStore.tagSeats?.[timeLimit.player] ===
          context.roomStore.localSeat)) &&
    container.conn.ws.readyState === WebSocket.OPEN
  ) {
    sendTimeConfirm(container.conn);
  }
}
