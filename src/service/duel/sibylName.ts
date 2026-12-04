import { ygopro } from "@/api";
import { Container } from "@/container";
type MsgSibylName = ygopro.StocGameMessage.MsgSibylName;

export default (container: Container, sibylName: MsgSibylName) => {
  const context = container.context;
  const me = context.roomStore.getMePlayer();
  const op = context.roomStore.getOpPlayer();
  const firstIsMe = context.matStore.isMe(0);
  const first = sibylName.name_0_c || sibylName.name_0;
  const second = sibylName.name_1_c || sibylName.name_1;
  if (me) {
    me.name = firstIsMe ? first : second;
  }
  if (op) {
    op.name = firstIsMe ? second : first;
  }
};
