import { ygopro } from "@/api";
import { Container } from "@/container";
import i18next from "@/infra/i18n";

import { fetchEsHintMeta } from "./util";

export default (
  container: Container,
  _: ygopro.StocGameMessage.MsgAttackDisabled,
) => {
  container.context.matStore.clearAttack();
  fetchEsHintMeta({
    context: container.context,
    originMsg: i18next.t("Hint:Negated"),
  });
};
