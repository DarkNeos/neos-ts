import type { DuelList, ListRequest } from "@/stores/duelList";

import type { Dialog } from "./bridge";
import type { Choice } from "./session";

// Both sorting and option selection take a sequence of unique choices.
// The same owner validates and encodes the completed sequence for the UI.
export function listDialog(
  request: ListRequest,
  kind: "sort" | "option",
  title: () => string,
  options: { info: string; response: number }[],
  list: DuelList,
): Dialog {
  const { count } = list;
  const label = (i: number) => "#" + (i + 1) + " " + options[i].info;
  return {
    ...request,
    kind,
    question: () =>
      [
        title(),
        "Choose " + count,
        "Picked: " +
          list.selected
            .map((response) =>
              label(options.findIndex((o) => o.response === response)),
            )
            .join(", "),
      ].join(" · "),
    choices: () => {
      const { selected } = list;
      const result: Choice[] = [];
      options.forEach(({ response }, i) => {
        const picked = count !== 1 && selected.includes(response);
        if (count !== 1 && !picked && selected.length >= count) return;
        result.push({
          description:
            (picked ? "REMOVE " : kind === "option" ? "OPTION " : "ORDER ") +
            label(i),
          local: count !== 1,
          submit: (initiator) => {
            if (count === 1) return request.submit([response], initiator);
            return list.toggle(response, initiator);
          },
        });
      });
      if (selected.length === count)
        result.push({
          description: "SUBMIT " + kind,
          submit: (initiator) => request.submit([...selected], initiator),
        });
      if (kind === "sort")
        result.push({
          description: "KEEP order",
          submit: (initiator) => request.submit([], initiator),
        });
      return result;
    },
  };
}
