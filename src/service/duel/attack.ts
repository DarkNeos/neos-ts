import { ygopro } from "@/api";
import { Container } from "@/container";
import i18next from "@/infra/i18n";
import { presentationDelay } from "@/infra/presentationDelay";

import { fetchEsHintMeta } from "./util";

export default async (
  container: Container,
  attack: ygopro.StocGameMessage.MsgAttack,
) => {
  const context = container.context;
  context.matStore.clearAttack();
  fetchEsHintMeta({
    context,
    originMsg: attack.direct_attack
      ? i18next.t("Hint:Direct")
      : i18next.t("Hint:Attack"),
    location: attack.attacker_location,
  });

  const attacker = context.cardStore.find(attack.attacker_location);
  const target =
    attack.target_location && context.cardStore.find(attack.target_location);
  if (!attacker || (!attack.direct_attack && !target)) return;
  context.matStore.attackMessage = attack;
  context.matStore.attackDeclaration = {
    attackerUuid: attacker.uuid,
    targetUuid: target?.uuid,
    directAttack: attack.direct_attack,
  };
  if (!container.context.headless) await presentationDelay(200);
};
