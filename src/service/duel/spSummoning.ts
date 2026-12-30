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
  const type = fetchCard(spSummoning.code).data.type ?? 0;
  if (!container.context.headless)
    playEffect(
      type & TYPE_TOKEN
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
  if (!container.context.headless)
    await displaySummonEffect(spSummoning.location, type, "special");
};
