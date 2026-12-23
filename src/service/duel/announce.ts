import { fetchStrings, Region, ygopro } from "@/api";
import i18next from "@/infra/i18n";

import type { Offer } from "./agent/bridge";
import { displayAnnounceModal, displayOptionModal } from "./decisions";
import MsgAnnounce = ygopro.StocGameMessage.MsgAnnounce;

export default async (announce: MsgAnnounce, offer?: Offer) => {
  const type_ = announce.announce_type;
  let min = announce.min;
  if (
    type_ === MsgAnnounce.AnnounceType.Card ||
    type_ === MsgAnnounce.AnnounceType.Number
  ) {
    min = 1;
  }

  switch (type_) {
    case MsgAnnounce.AnnounceType.RACE: {
      await displayOptionModal(
        i18next.t("Duel:DeclareRaces", { amount: min }),
        announce.options.map((option) => ({
          info: fetchStrings(Region.System, 1020 + option.code),
          response: option.response,
        })),
        min,
        offer,
      );

      break;
    }
    case MsgAnnounce.AnnounceType.Attribute: {
      await displayOptionModal(
        i18next.t("Duel:DeclareAttributes", { amount: min }),
        announce.options.map((option) => ({
          info: fetchStrings(Region.System, 1010 + option.code),
          response: option.response,
        })),
        min,
        offer,
      );

      break;
    }
    case MsgAnnounce.AnnounceType.Card: {
      await displayAnnounceModal(
        announce.options.map((option) => option.code),
        offer,
      );

      break;
    }
    case MsgAnnounce.AnnounceType.Number: {
      await displayOptionModal(
        fetchStrings(Region.System, 565),
        announce.options.map((option) => ({
          info: option.code.toString(),
          response: option.response,
        })),
        min,
        offer,
      );

      break;
    }
    default: {
      console.warn(`Unknown announce_type = ${type_}`);
    }
  }
};
