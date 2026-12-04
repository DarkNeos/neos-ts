import { ygopro } from "@/api";
import { Container } from "@/container";

export default function handleHsWatchChange(
  container: Container,
  message: Extract<ygopro.YgoStocMsg, { msg: "stoc_hs_watch_change" }>,
) {
  const count = message.stoc_hs_watch_change.count;
  container.context.roomStore.observerCount = count;
}
