import { fetchCard, ygopro } from "@/api";
import { TYPE_TOKEN } from "@/common";
import { Container } from "@/container";
import { AudioActionType, playEffect } from "@/infra/audio";
import i18next from "@/infra/i18n";
import { displaySummonEffect } from "@/ui/Duel/PlayMat/SummonEffect";

import { fetchEsHintMeta } from "./util";

export default async (
  container: Container,
  spSummoning: ygopro.StocGameMessage.MsgSpSummoning,
) => {
  if (container.conn.cancelled) return;
  const card = fetchCard(spSummoning.code);
  playEffect(
    (card.data.type ?? 0) & TYPE_TOKEN
      ? AudioActionType.SOUND_TOKEN
      : AudioActionType.SOUND_SPECIAL_SUMMON,
  );

  const context = container.context;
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
  await displaySummonEffect(spSummoning.location, card, "special");
};
