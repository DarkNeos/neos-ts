import type { Dialog } from "./bridge";
import type { Choice } from "./session";

interface ListRequest {
  current(): boolean;
  result: Promise<unknown>;
  submit(values: number[]): boolean;
}

// Both sorting and option selection take a sequence of unique choices.
// The same owner validates and encodes the completed sequence for the UI.
export function listDialog(
  request: ListRequest,
  kind: "sort" | "option",
  title: () => string,
  options: { info: string; response: number }[],
  count: number,
): Dialog {
  const selected: number[] = [];
  const label = (i: number) => "#" + (i + 1) + " " + options[i].info;
  return {
    ...request,
    kind,
    question: () =>
      [
        title(),
        "Choose " + count,
        "Picked: " + selected.map(label).join(", "),
      ].join(" · "),
    choices: () => {
      const result: Choice[] = [];
      options.forEach(({ response }, i) => {
        const index = selected.indexOf(i);
        if (index < 0 && selected.length === count) return;
        result.push({
          description:
            (index >= 0
              ? "REMOVE "
              : kind === "option"
              ? "OPTION "
              : "ORDER ") + label(i),
          local: count !== 1,
          submit: () => {
            if (count === 1) return request.submit([response]);
            if (index >= 0) selected.splice(index, 1);
            else selected.push(i);
            return true;
          },
        });
      });
      if (selected.length === count)
        result.push({
          description: "SUBMIT " + kind,
          submit: () =>
            request.submit(selected.map((i) => options[i].response)),
        });
      if (kind === "sort")
        result.push({
          description: "KEEP order",
          submit: () => request.submit([]),
        });
      return result;
    },
  };
}
