import { ygopro } from "@/api";
import { Container } from "@/container";
import { AudioActionType, playEffect } from "@/infra/audio";

export default function handleChat(
  container: Container,
  message: Extract<ygopro.YgoStocMsg, { msg: "stoc_chat" }>,
) {
  if (!container.context.headless) playEffect(AudioActionType.SOUND_CHAT);
  const context = container.context;
  const chat = message.stoc_chat;
  context.chatStore.receive(chat.player, chat.msg);
}
