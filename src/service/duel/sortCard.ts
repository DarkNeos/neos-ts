import { fetchCard, ygopro } from "@/api";

import type { Offer } from "./agent/bridge";
import { displaySortCardModal } from "./decisions";

type MsgSortCard = ygopro.StocGameMessage.MsgSortCard;

export default async (sortCard: MsgSortCard, offer?: Offer) => {
  const options = sortCard.options.map(({ code, response }) => {
    const meta = fetchCard(code!);
    return {
      meta,
      response: response!,
    };
  });
  await displaySortCardModal(options, offer);
};
