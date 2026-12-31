import { ygopro } from "@/api";
import { Container } from "@/container";

import { offerFor } from "./agent/bridge";
import { countersFor } from "./counters";
type MsgSelectCounter = ygopro.StocGameMessage.MsgSelectCounter;

export default async (
  container: Container,
  selectCounter: MsgSelectCounter,
) => {
  const context = container.context;
  await countersFor(container).displayCheckCounterModal(
    {
      counterType: selectCounter.counter_type,
      min: selectCounter.min,
      options: selectCounter.options!.map(
        ({ location, code, counter_count }) => {
          const id = context.cardStore.find(location)?.code;
          const newCode = code ? code : id || 0;

          return {
            location,
            code: newCode,
            max: counter_count!,
          };
        },
      ),
    },
    container,
    offerFor(container, selectCounter.player),
  );
};
