import { fetchCard, ygopro } from "@/api";

import type { Offer } from "./agent/bridge";
import { decisionsFor } from "./decisions";

type MsgSortCard = ygopro.StocGameMessage.MsgSortCard;

export default async (sortCard: MsgSortCard, offer?: Offer) => {
  const options = sortCard.options.map(({ code, response, location }) => {
    const meta = fetchCard(code!);
    return {
      meta,
      location,
      response: response!,
    };
  });
  await decisionsFor(offer).displaySortCardModal(options, offer);
};
