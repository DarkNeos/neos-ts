import { useSnapshot } from "valtio";

import { ygopro } from "@/api";
import { cardStore, isMe, matStore } from "@/stores";
import i18next from "@/ui/I18N/resources";

import styles from "./index.module.scss";

const zones = [
  { zone: ygopro.CardZone.DECK, name: "Duel:Main" },
  { zone: ygopro.CardZone.EXTRA, name: "Duel:Extra" },
  { zone: ygopro.CardZone.GRAVE, name: "Duel:Grave" },
  { zone: ygopro.CardZone.REMOVED, name: "Duel:Banished" },
];

export const ZoneCounts = () => {
  const { inner } = useSnapshot(cardStore);
  const view = useSnapshot(matStore);

  return (
    <div className={styles.counts}>
      {[0, 1].map((controller) => {
        const own = isMe(controller, view);
        return (
          <div key={controller} data-player={own ? "me" : "op"}>
            {zones.map(({ zone, name }) => {
              const count = inner.filter(
                ({ location }) =>
                  location.controller === controller &&
                  location.zone === zone &&
                  !location.is_overlay,
              ).length;
              return (
                <span
                  key={zone}
                  className={styles.number}
                  data-testid="duel-zone-count"
                  data-controller={controller}
                  data-zone={ygopro.CardZone[zone]}
                  data-empty={count === 0}
                  aria-label={i18next.t("Duel:ZoneCount", {
                    side: i18next.t(
                      own ? "Menu:HistoryOwn" : "Menu:HistoryOther",
                    ),
                    zone: i18next.t(name),
                    count,
                  })}
                >
                  {count}
                </span>
              );
            })}
          </div>
        );
      })}
    </div>
  );
};
