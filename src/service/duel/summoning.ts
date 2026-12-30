import { fetchCard, ygopro } from "@/api";
import { Container } from "@/container";
import { AudioActionType } from "@/infra/audio";
import i18next from "@/infra/i18n";

import { fetchEsHintMeta } from "./util";

export default async (
  container: Container,
  summoning: ygopro.StocGameMessage.MsgSummoning,
) => {
  if (container.conn.cancelled) return;
  const context = container.context;
  context.presentation.sound(AudioActionType.SOUND_SUMMON);

  fetchEsHintMeta({
    context: context,
    originMsg: i18next.t("Hint:Summon"),
    cardID: summoning.code,
  });

  context.historyStore.putSummon(context, summoning.code, summoning.location);
  await context.presentation.summon(
    summoning.location,
    fetchCard(summoning.code).data.type ?? 0,
    "normal",
  );
};
