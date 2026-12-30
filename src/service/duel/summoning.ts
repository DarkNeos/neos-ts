import { fetchCard, ygopro } from "@/api";
import { Container } from "@/container";
import { AudioActionType, playEffect } from "@/infra/audio";
import i18next from "@/infra/i18n";
import { displaySummonEffect } from "@/ui/Duel/PlayMat/SummonEffect";

import { fetchEsHintMeta } from "./util";

export default async (
  container: Container,
  summoning: ygopro.StocGameMessage.MsgSummoning,
) => {
  if (container.conn.cancelled) return;
  if (!container.context.headless) playEffect(AudioActionType.SOUND_SUMMON);

  const context = container.context;
  fetchEsHintMeta({
    context: context,
    originMsg: i18next.t("Hint:Summon"),
    cardID: summoning.code,
  });

  context.historyStore.putSummon(context, summoning.code, summoning.location);
  if (!container.context.headless)
    await displaySummonEffect(
      summoning.location,
      fetchCard(summoning.code).data.type ?? 0,
      "normal",
    );
};
