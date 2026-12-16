import type { ygopro } from "@/api";
import type { Container } from "@/container";

import { openActiveActions } from "./activeActions";
import { publishAgentPrompt } from "./agent/bridge";

export default async (
  container: Container,
  message: ygopro.StocGameMessage.MsgSelectIdleCmd,
) => {
  openActiveActions(container, { source: "idle", message });
  publishAgentPrompt(container, "idle", message.player);
};
