import type { Page } from "@playwright/test";

// Editor workflows start with the same state as a returning player.
// First visits use a fresh context in deck-tour-first-visit.spec.ts.
export async function returningDeckEditor({ page }: { page: Page }) {
  await page.addInitScript(() =>
    localStorage.setItem("neos.deckTour.seen", "1"),
  );
}
