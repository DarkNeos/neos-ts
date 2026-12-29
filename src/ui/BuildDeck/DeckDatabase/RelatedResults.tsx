import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { type CardMeta, fetchStrings, getSetNames, Region } from "@/api";
import type { indexRelatedCards, RelatedResult } from "@/api/relatedCards";
import { Race2StringCodeMap } from "@/common";
import { Loading } from "@/ui/Shared";

import { CardResults } from "./CardResults";
import styles from "./CardResults/index.module.scss";

const indexes = new WeakMap<CardMeta[], ReturnType<typeof indexRelatedCards>>();

interface Lookup {
  catalog: CardMeta[];
  source: number;
  result?: RelatedResult;
}

export function RelatedResults({
  catalog,
  source,
  scrollToTop,
}: {
  catalog: CardMeta[];
  source: number;
  scrollToTop: () => void;
}) {
  const { t } = useTranslation("BuildDeck");
  const [lookup, setLookup] = useState<Lookup>();
  useEffect(() => {
    let active = true;
    import("@/api/relatedCards")
      .then(({ indexRelatedCards }) => {
        if (!active) return;
        let find = indexes.get(catalog);
        if (!find) {
          const races = new Map<number, string>();
          for (const [race, label] of Race2StringCodeMap)
            races.set(race, fetchStrings(Region.System, label));
          find = indexRelatedCards(catalog, getSetNames(), races);
          indexes.set(catalog, find);
        }
        setLookup({ catalog, source, result: find(source) });
      })
      .catch(() => {
        if (active) setLookup({ catalog, source });
      });
    return () => {
      active = false;
    };
  }, [catalog, source]);

  if (lookup?.catalog !== catalog || lookup.source !== source)
    return <Loading />;
  if (!lookup.result)
    return (
      <div className={styles.empty} role="alert">
        {t("RelatedFailed")}
      </div>
    );
  return (
    <CardResults
      guideAdd={false}
      results={lookup.result.cards}
      reasons={lookup.result.reasons}
      scrollToTop={scrollToTop}
    />
  );
}
