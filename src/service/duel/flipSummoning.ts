import { fetchCard, ygopro } from "@/api";
import { Container } from "@/container";
import { AudioActionType } from "@/infra/audio";
import i18next from "@/infra/i18n";

import { fetchEsHintMeta } from "./util";

export default async (
  container: Container,
  flipSummoning: ygopro.StocGameMessage.MsgFlipSummoning,
) => {
  if (container.conn.cancelled) return;
  const context = container.context;
  context.presentation.sound(AudioActionType.SOUND_FILP);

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
  await context.presentation.summon(
    flipSummoning.location,
    fetchCard(flipSummoning.code).data.type ?? 0,
    "flip",
  );
};
