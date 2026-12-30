import { type CardMeta, fetchCard, ygopro } from "@/api";
import type { Container } from "@/container";
import type {
  openAnswers,
  openCounters,
  openDeclaration,
} from "@/stores/duelPrompts";

import type { Dialog } from "./bridge";
import { describeSlot } from "./selection";
import type { Choice } from "./session";

export function yesNoDialog(
  request: ReturnType<typeof openAnswers<boolean>>,
  title: string,
  code: number,
  confirmOnly: boolean,
): Dialog {
  return {
    ...request,
    kind: confirmOnly ? "confirm" : "yesNo",
    question: () => [title, code || ""].filter(Boolean).join(" "),
    choices: () =>
      request.answers.map((yes) => ({
        description: confirmOnly ? "CONFIRM" : yes ? "YES" : "NO",
        submit: (initiator) => request.submit(yes, initiator),
      })),
  };
}

export function revealText(codes: number[]) {
  return (
    "Revealed cards: " +
    codes
      .map((code) =>
        code ? code + " " + (fetchCard(code).text.name ?? "") : "unknown",
      )
      .join(", ")
  );
}

export function revealDialog(
  request: ReturnType<typeof openAnswers<boolean>>,
  codes: number[],
): Dialog {
  return {
    ...yesNoDialog(request, "", 0, true),
    question: () => revealText(codes),
  };
}

export function positionDialog(
  request: ReturnType<typeof openAnswers<ygopro.CardPosition>>,
  code: number,
): Dialog {
  return {
    ...request,
    kind: "position",
    question: () => "Choose a position for " + code,
    choices: () =>
      request.answers.map((pos) => ({
        description: "POSITION " + ygopro.CardPosition[pos],
        submit: (initiator) => request.submit(pos, initiator),
      })),
  };
}

export function counterDialog(
  container: Container,
  pending: ReturnType<typeof openCounters>,
  request: {
    min: number;
    counterType: number;
    options: { max: number; location?: ygopro.CardLocation }[];
  },
): Dialog {
  const { state } = pending;
  return {
    ...pending,
    kind: "counter",
    question: () =>
      "Remove " +
      request.min +
      " counters of type " +
      request.counterType +
      ". Assigned: " +
      state.counts.join(", "),
    choices: () => {
      const result: Choice[] = [];
      request.options.forEach(({ location, max }, i) => {
        const label =
          "#" +
          (i + 1) +
          " " +
          describeSlot(container, location) +
          " " +
          state.counts[i] +
          "/" +
          max;
        for (const delta of [1, -1]) {
          if (!pending.canAdjust(i, delta)) continue;
          result.push({
            description: (delta === 1 ? "TAKE " : "RETURN ") + label,
            local: true,
            submit: (initiator) => pending.adjust(i, delta, initiator),
          });
        }
      });
      if (pending.valid())
        result.push({
          description: "SUBMIT counters",
          submit: pending.submit,
        });
      return result;
    },
  };
}

export function declarationDialog(
  request: ReturnType<typeof openDeclaration<CardMeta>>,
): Dialog {
  const search = (query: string | number, page: number): Choice[] => {
    const text = String(query).trim();
    const numeric = /^\d+$/.test(text);
    if (typeof query === "number" && !numeric) return [];
    const cards = numeric ? request.lookup(Number(text)) : request.search(text);
    return cards.slice(page * 24, page * 24 + 24).map(({ id, text }) => ({
      description: "DECLARE " + id + " " + text.name,
      submit: (initiator) => request.submit(id, initiator),
    }));
  };
  let first: Choice[] | undefined;
  return {
    ...request,
    kind: "announce",
    question: () =>
      "Declare one legal card. Use declarations(requestId, query, page) to filter.",
    search,
    choices: () => (first ??= search("", 0)),
  };
}
