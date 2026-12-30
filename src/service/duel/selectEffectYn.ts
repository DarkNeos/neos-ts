import { fetchStrings, Region, type ygopro } from "@/api";
import { CardMeta, fetchCard } from "@/api/cards";
import { formatCardName } from "@/api/cardText";

import type { Offer } from "./agent/bridge";
import { decisionsFor } from "./decisions";

type MsgSelectEffectYn = ygopro.StocGameMessage.MsgSelectEffectYn;

// 这里改成了 async 不知道有没有影响
export default async (selectEffectYn: MsgSelectEffectYn, offer?: Offer) => {
  const code = selectEffectYn.code;
  const location = selectEffectYn.location;
  const effect_description = selectEffectYn.effect_description;

  const textGenerator =
    effect_description === 0 || effect_description === 221
      ? (
          desc: string,
          cardMeta: CardMeta,
          cardLocation: ygopro.CardLocation,
        ) => {
          const desc1 = desc.replace(
            `[%ls]`,
            fetchStrings(Region.System, cardLocation.zone + 1000),
          );
          const desc2 = formatCardName(
            desc1,
            cardMeta.text.name || "?",
            "[%ls]",
          );
          return desc2;
        }
      : (desc: string, cardMeta: CardMeta, _: ygopro.CardLocation) => {
          const desc1 = formatCardName(
            desc,
            cardMeta.text.name || "?",
            "[%ls]",
          );
          return desc1;
        };

  // TODO: 国际化文案

  const desc = fetchStrings(
    Region.System,
    effect_description === 0 ? 200 : effect_description,
  );
  const meta = fetchCard(code);
  await decisionsFor(offer).displayYesNoModal(
    textGenerator(desc, meta, location),
    false,
    code,
    offer,
    undefined,
    location,
  );
};
