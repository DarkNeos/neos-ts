import { ygopro } from "@/api";
import i18next from "@/infra/i18n";

import MsgUpdateHp = ygopro.StocGameMessage.MsgUpdateHp;
import { Container } from "@/container";
import { AudioActionType, changeScene, playEffect } from "@/infra/audio";
import { displayLifeChange } from "@/ui/Duel/PlayMat/LifeChange";

import { fetchEsHintMeta } from "./util";

export default async (
  container: Container,
  msgUpdateHp: MsgUpdateHp,
  source?: "cost",
) => {
  const context = container.context;
  const player = context.matStore.initInfo.of(msgUpdateHp.player);
  let amount = 0;
  if (msgUpdateHp.type_ === MsgUpdateHp.ActionType.DAMAGE) {
    if (source !== "cost") {
      if (!container.context.headless) playEffect(AudioActionType.SOUND_DAMAGE);
      fetchEsHintMeta({ context, originMsg: i18next.t("Hint:Damage") });
    }
    amount = -msgUpdateHp.value;
  } else if (msgUpdateHp.type_ === MsgUpdateHp.ActionType.RECOVER) {
    if (!container.context.headless) playEffect(AudioActionType.SOUND_RECOVER);
    fetchEsHintMeta({ context, originMsg: i18next.t("Hint:Recover") });
    amount = msgUpdateHp.value;
  }
  player.life += amount;
  if (context.headless) return;
  if (
    context.matStore.initInfo.me.life >
    context.matStore.initInfo.op.life * 2
  ) {
    changeScene(AudioActionType.BGM_ADVANTAGE);
  }
  if (
    context.matStore.initInfo.me.life * 2 <
    context.matStore.initInfo.op.life
  ) {
    changeScene(AudioActionType.BGM_DISADVANTAGE);
  }
  await displayLifeChange(
    context.matStore.isMe(msgUpdateHp.player),
    amount,
    source,
  );
};
