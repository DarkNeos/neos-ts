import { Tour } from "@/ui/Shared/Tour";
import { createTourPreference } from "@/ui/Shared/Tour/firstVisit";

import { editDeckStore } from "../store";
import { compactDeckQuery } from "../utils";

export const deckTourPreference = createTourPreference("neos.deckTour.seen");

export const steps = [
  "Search",
  "Add",
  "Remove",
  "Move",
  "Import",
  "Environment",
  "Filter",
  "Publish",
  "Find",
  "Use",
] as const;
export type Step = (typeof steps)[number];

const find = (selector: string) =>
  document.querySelector<HTMLElement>(selector);
const control = (name: string) => find(`[data-tour="${name}"]`);
const menuItem = (name: string) =>
  find(`.neos-dropdown:not(.neos-dropdown-hidden) [data-tour="${name}"]`);

function targets(step: Step, addingFirstCard: boolean) {
  const query = find('[data-tour="query"] > .neos-input-affix-wrapper');
  const main = find('[data-card-source="main"]:last-child');
  const cardsTab = find('[data-tour="cards"][aria-pressed="false"]');
  const decksTab = find('[data-tour="decks"][aria-pressed="false"]');
  const touch = window.matchMedia(compactDeckQuery).matches;
  // Never point through a card inspector to a control underneath it.
  const dismiss = control("detailClose");
  const removable =
    step === "Remove"
      ? main ?? find("[data-deck-zone] [data-card-code]")
      : main;
  if ((step === "Remove" || step === "Move") && !removable) {
    if (!dismiss)
      return {
        target: cardsTab ?? query,
        instruction: "Empty",
        needsCard: true,
      };
    // An inspector opened from search can fill the empty deck. An inspector
    // left open after removing the last copy should offer Close instead.
    if (addingFirstCard) {
      const plus = find('[data-tour-zone="main"] [data-tour="plus"]');
      return {
        target: plus ?? dismiss,
        instruction: plus ? "Empty" : "CloseInspector",
        hint: !plus && control("limit") ? "AtLimit" : undefined,
        needsCard: true,
      };
    }
    return { target: dismiss, instruction: "CloseInspector" };
  }
  if (dismiss && step !== "Remove" && step !== "Add" && step !== "Move")
    return { target: dismiss, instruction: "CloseInspector" };
  switch (step) {
    case "Search":
      return { target: cardsTab ?? query };
    case "Add": {
      const code = find("[data-tour-card]")?.dataset.tourCard;
      const example = code
        ? find(`[data-card-source="search"][data-card-code="${code}"]`)
        : undefined;
      const plus = control("plus");
      if (dismiss && !plus)
        return {
          target: dismiss,
          hint: control("limit") ? "AtLimit" : undefined,
          instruction: "CloseInspector",
        };
      if (!cardsTab && !plus && !example && find('[data-card-source="search"]'))
        return { target: query, instruction: "AtLimit" };
      return {
        target: plus ?? cardsTab ?? example ?? query,
        hint: !example && !cardsTab && !plus ? "NoCards" : undefined,
        instruction: touch ? "TouchAdd" : "AddHint",
      };
    }
    case "Remove": {
      const minus = find('[data-tour="minus"]:enabled');
      return {
        target: minus ?? dismiss ?? removable,
        instruction:
          dismiss && !minus
            ? "CloseInspector"
            : touch
            ? "TouchRemove"
            : "RemoveHint",
      };
    }
    case "Move": {
      const card = editDeckStore.main.at(-1);
      const blocked =
        card && !editDeckStore.canAdd(card, "side", "main").result;
      if (dismiss) {
        const minus = blocked
          ? find('[data-tour-zone="side"] [data-tour="minus"]:enabled')
          : null;
        return {
          target: minus ?? dismiss,
          instruction: minus ? "MoveBlocked" : "CloseInspector",
        };
      }
      return {
        target: main,
        destination: find('[data-deck-zone="side"]'),
        instruction: blocked ? "MoveBlocked" : undefined,
      };
    }
    case "Import":
      return {
        target: menuItem("file") ?? find('[data-testid="deck-library-add"]'),
      };
    case "Environment":
      // The select menu lives in a portal. Leave space for the active menu
      // or, once closed, the banlist next to the highlighted selector.
      return {
        target: find('[data-testid="deck-environment-select"]'),
        avoid:
          find(".neos-select-dropdown:not(.neos-select-dropdown-hidden)") ??
          find('[data-testid="banlist-select"]'),
      };
    case "Filter":
      return { target: cardsTab ?? control("filter") };
    case "Publish": {
      const actions =
        menuItem("publish") ??
        find('[data-selected="true"] [data-tour="actions"]') ??
        control("actions");
      return {
        target: actions ?? find('[data-testid="deck-library-local"] button'),
        hint: actions ? undefined : "NoLocal",
      };
    }
    case "Find":
    case "Use": {
      const result = find('[data-testid="mdpro-online-deck"]');
      const personalScope = control("mine");
      if (personalScope) return { target: personalScope, hint: "Scope" };
      if (step === "Find") return { target: decksTab ?? query };
      return {
        target: decksTab ?? result ?? query,
        hint: result ? undefined : "NoDecks",
      };
    }
  }
}

function resolveStep(step: Step) {
  let addingFirstCard = false;
  return () => {
    const result = targets(step, addingFirstCard);
    addingFirstCard = !!result.needsCard;
    const { target, destination } = result;
    return {
      ...result,
      reveal() {
        if (
          !target ||
          target.closest('[role="menu"],[data-testid="deck-card-detail"]')
        )
          return;
        target.scrollIntoView({ block: "center", inline: "nearest" });
        // Scrolling the entire Side Deck can hide the source card.
        destination
          ?.querySelector("h2")
          ?.scrollIntoView({ block: "nearest", inline: "nearest" });
      },
    };
  };
}

export function DeckTour(props: {
  step: Step;
  automatic: boolean;
  onVisit: (next?: Step, automatic?: boolean) => void;
}) {
  return (
    <Tour
      {...props}
      steps={steps}
      namespace="DeckTour"
      preference={deckTourPreference}
      resolveStep={resolveStep}
    />
  );
}
