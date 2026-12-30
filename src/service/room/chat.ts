import { ygopro } from "@/api";
import { Container } from "@/container";
import { AudioActionType } from "@/infra/audio";

export default function handleChat(
  container: Container,
  message: Extract<ygopro.YgoStocMsg, { msg: "stoc_chat" }>,
) {
  const context = container.context;
  context.presentation.sound(AudioActionType.SOUND_CHAT);
  const chat = message.stoc_chat;
  context.chatStore.receive(chat.player, chat.msg);
}
