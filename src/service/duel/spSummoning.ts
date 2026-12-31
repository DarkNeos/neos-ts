import { fetchCard, ygopro } from "@/api";
import { TYPE_TOKEN } from "@/common";
import { Container } from "@/container";
import { AudioActionType } from "@/infra/audio";
import i18next from "@/infra/i18n";

import { fetchEsHintMeta } from "./util";

export default async (
  container: Container,
  spSummoning: ygopro.StocGameMessage.MsgSpSummoning,
) => {
  if (container.conn.cancelled) return;
  const type = fetchCard(spSummoning.code).data.type ?? 0;
  const context = container.context;
  context.presentation.sound(
    type & TYPE_TOKEN
      ? AudioActionType.SOUND_TOKEN
      : AudioActionType.SOUND_SPECIAL_SUMMON,
  );

  fetchEsHintMeta({
    context: context,
    originMsg: i18next.t("Hint:Special"),
    cardID: spSummoning.code,
  });

  context.historyStore.putSpSummon(
    context,
    spSummoning.code,
    spSummoning.location,
  );
  await context.presentation.summon(spSummoning.location, type, "special");
};
