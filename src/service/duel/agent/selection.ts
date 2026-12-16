import { ygopro } from "@/api";
import { isGraveInspectionBlocked } from "@/api/duelHints";
import type { Container } from "@/container";
import { selectionPrompt } from "@/stores/cardSelectionProcess";
import type { CardSelectionOption } from "@/stores/cardSelectionTypes";
import { duelSelection } from "@/stores/duelSelection";
import { chooseFieldCandidate } from "@/stores/fieldSelection";

import type { Offer } from "./bridge";
import type { Choice } from "./session";

export function describeSlot(
  container: Container,
  location?: ygopro.CardLocation,
) {
  if (!location) return "";
  const { controller, zone, sequence, is_overlay, overlay_sequence } = location;
  const side = container.context.matStore.isMe(controller)
    ? "self"
    : "opponent";
  const slot = zone === ygopro.CardZone.DECK ? "" : "[" + sequence + "]";
  return (
    side +
    " " +
    ygopro.CardZone[zone] +
    slot +
    (is_overlay ? " material " + overlay_sequence : "")
  );
}

function describeCard(container: Container, option: CardSelectionOption) {
  const { matStore: mat } = container.context;
  const {
    location,
    meta,
    offeredCode,
    level1,
    level2,
    tributeValue,
    effectDesc,
  } = option;
  const disclosed =
    offeredCode && (!location || !isGraveInspectionBlocked(location, mat));
  return [
    describeSlot(container, location),
    disclosed ? [offeredCode, meta.text.name].join(" ") : "unknown card",
    tributeValue ? "tribute " + tributeValue : "",
    level1 !== undefined
      ? "value " + level1 + (level2 ? " or " + level2 : "")
      : "",
    disclosed ? effectDesc : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export function offerSelection(
  container: Container,
  offer: Offer,
  result: Promise<unknown>,
) {
  const { state } = duelSelection;
  const request = state.request;
  if (!request) return;
  const {
    isChain,
    single,
    min,
    max,
    totalLevels,
    overflow,
    selectables,
    mustSelects,
  } = request;
  const kind = selectionPrompt(request);
  // A modal's preselection is a visual aid for immediate answers. It is
  // neither a local edit nor a server selection the agent can undo.
  const direct =
    single ||
    isChain ||
    (max === 1 && !overflow && min === 1 && kind === "card");
  const label = (i: number) =>
    "#" + (i + 1) + " " + describeCard(container, selectables[i]);
  const { hint } = container.context.matStore;
  offer({
    kind,
    result,
    current: () => state.active && state.request === request,
    question: () =>
      [
        hint.esHint,
        hint.esSelectHint,
        isChain
          ? "Choose a chain effect"
          : single
          ? "Change one server selection"
          : kind === "tribute"
          ? "Tribute value at least " + min + " using at most " + max + " cards"
          : "Choose " + min + "–" + max + " cards",
        kind === "sum"
          ? "sum " + (overflow ? "at least " : "exactly ") + totalLevels
          : "",
        ...mustSelects.map((c) => "Required: " + describeCard(container, c)),
        ...(direct ? [] : state.selected.map((i) => "Picked: " + label(i))),
      ]
        .filter(Boolean)
        .join(" · "),
    choices: () => {
      const choices: Choice[] = [];
      selectables.forEach((card, i) => {
        if (!duelSelection.canChoose(i)) return;
        const selected = state.selected.includes(i);
        const verb = isChain
          ? "CHAIN"
          : single
          ? card.selected
            ? "UNSELECT"
            : "SELECT"
          : selected && !direct
          ? "REMOVE"
          : "PICK";
        choices.push({
          description: verb + " " + label(i),
          local: !direct,
          submit: (initiator) => {
            if (direct) return duelSelection.quickSubmit(i, initiator) === true;
            chooseFieldCandidate(i, initiator);
            return state.selected.includes(i) !== selected;
          },
        });
      });
      if (state.valid && !direct)
        choices.push({
          description: "SUBMIT selection",
          submit: (initiator) => duelSelection.submit(initiator) === true,
        });
      if (request.finishable)
        choices.push({
          description: "FINISH selection",
          submit: (initiator) =>
            duelSelection.finishSelection(initiator) === true,
        });
      if (request.cancelable)
        choices.push({
          description: isChain ? "PASS chain" : "CANCEL selection",
          submit: (initiator) => duelSelection.cancel(initiator) === true,
        });
      return choices;
    },
  });
}
