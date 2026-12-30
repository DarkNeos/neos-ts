import { fetchCard, ygopro } from "@/api";
import { Container } from "@/container";
import { AudioActionType, playEffect } from "@/infra/audio";
import i18next from "@/infra/i18n";
import { displaySummonEffect } from "@/ui/Duel/PlayMat/SummonEffect";

import { fetchEsHintMeta } from "./util";

export default async (
  container: Container,
  flipSummoning: ygopro.StocGameMessage.MsgFlipSummoning,
) => {
  if (container.conn.cancelled) return;
  if (!container.context.headless) playEffect(AudioActionType.SOUND_FILP);

  const context = container.context;
  fetchEsHintMeta({
    context: context,
    originMsg: i18next.t("Hint:Flip"),
    cardID: flipSummoning.code,
  });

  context.historyStore.putFlipSummon(
    context,
    flipSummoning.code,
    flipSummoning.location,
  );
  if (!container.context.headless)
    await displaySummonEffect(
      flipSummoning.location,
      fetchCard(flipSummoning.code).data.type ?? 0,
      "flip",
    );
};
