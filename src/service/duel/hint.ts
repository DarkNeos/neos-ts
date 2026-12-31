import { fetchCard, getStrings, ygopro } from "@/api";
import { hintZones, maskHintText } from "@/api/duelHints";
import i18next from "@/infra/i18n";
import { fetchCommonHintMeta, fetchSelectHintMeta } from "@/stores";
import { showCardModal } from "@/ui/Duel/Message/CardModal";
import { callCardFocus } from "@/ui/Duel/PlayMat/Card";

import MsgHint = ygopro.StocGameMessage.MsgHint;
import { Container } from "@/container";

import { fetchEsHintMeta } from "./util";

export default async (container: Container, hint: MsgHint) => {
  const { context } = container;
  const record = (text: string, code = 0) => {
    context.matStore.hint.esHint = i18next.t("Hint:ByPlayer", {
      side: i18next.t(
        context.matStore.isMe(hint.player)
          ? "Menu:HistoryOwn"
          : "Menu:HistoryOther",
      ),
      text,
    });
    context.historyStore.putHint(context, hint.player, text, code);
  };
  switch (hint.hint_type) {
    case MsgHint.HintType.HINT_EVENT: {
      await fetchEsHintMeta({
        context: container.context,
        originMsg: getStrings(hint.hint_data),
      });
      break;
    }
    case MsgHint.HintType.HINT_MESSAGE: {
      fetchCommonHintMeta(context.matStore, hint.hint_data);
      break;
    }
    case MsgHint.HintType.HINT_SELECTMSG: {
      fetchSelectHintMeta(context.matStore, {
        selectHintData: hint.hint_data,
        selectPlace: hint.selectPlace,
        esHint: "",
      });
      break;
    }
    case MsgHint.HintType.HINT_OPSELECTED:
      record(`${i18next.t("Hint:Chosen")}${getStrings(hint.hint_data)}`);
      break;
    case MsgHint.HintType.HINT_RACE:
      record(
        `${i18next.t("Hint:Race")}${maskHintText(hint.hint_data, "race")}`,
      );
      break;
    case MsgHint.HintType.HINT_ATTRIB:
      record(
        `${i18next.t("Hint:Attribute")}${maskHintText(
          hint.hint_data,
          "attribute",
        )}`,
      );
      break;
    case MsgHint.HintType.HINT_CODE:
      record(
        `${i18next.t("Hint:Name")}${
          fetchCard(hint.hint_data).text.name || hint.hint_data
        }`,
        hint.hint_data,
      );
      break;
    case MsgHint.HintType.HINT_NUMBER:
      record(`${i18next.t("Hint:Number")}${hint.hint_data}`);
      break;
    case MsgHint.HintType.HINT_EFFECT:
    case MsgHint.HintType.HINT_CARD: {
      const meta = fetchCard(hint.hint_data);
      record(
        `${i18next.t("Hint:Reveal")}${meta.text.name || hint.hint_data}`,
        hint.hint_data,
      );
      await context.presentation.run(async () => {
        showCardModal({ meta });
        const card = context.cardStore.inner.find(
          (card) => card.code === hint.hint_data,
        );
        if (card) await callCardFocus(card.uuid);
      });
      break;
    }
    case MsgHint.HintType.HINT_ZONE: {
      const locations = hintZones(hint.hint_data, hint.player).filter(
        (location, _, all) =>
          location.zone !== ygopro.CardZone.MZONE ||
          location.sequence < 5 ||
          context.matStore.isMe(location.controller) ||
          !all.some(
            (other) =>
              other.zone === location.zone &&
              other.controller !== location.controller &&
              other.sequence === 11 - location.sequence,
          ),
      );
      context.matStore.hint.zones = locations;
      context.matStore.hint.zoneHintAt = Date.now();
      const zones = locations.map(({ controller, zone, sequence }) => {
        const side = context.matStore.isMe(controller)
          ? i18next.t("Menu:HistoryOwn")
          : i18next.t("Menu:HistoryOther");
        const name =
          zone === ygopro.CardZone.MZONE
            ? sequence < 5
              ? `${i18next.t("Hint:Monster")} ${sequence + 1}`
              : `${i18next.t("Menu:HistoryExtraZone")} ${sequence - 4}`
            : sequence < 5
            ? `${i18next.t("Hint:Spell")} ${sequence + 1}`
            : sequence === 5
            ? i18next.t("Menu:HistoryFieldZone")
            : `${i18next.t("Menu:HistoryPendulumZone")} ${sequence - 5}`;
        return i18next.t("Menu:HistoryZone", { side, zone: name });
      });
      if (zones.length) record(`${i18next.t("Hint:Zone")}${zones.join("、")}`);
      break;
    }
    default: {
      console.log(`Unhandled hint type ${MsgHint.HintType[hint.hint_type]}`);
    }
  }
};
