import { expect, type Page } from "@playwright/test";
import { mockLobbyResources } from "./lobbyResources";

export async function openOpponent(
  page: Page,
  deck = "Hero",
  prepare?: () => Promise<void>,
) {
  page.on("pageerror", (e) => console.error("page error", e.message));
  await mockLobbyResources(page);
  await page.route("**/ygopro-images-*/**", (r) => r.abort());
  await page.goto("/match");
  await expect(page.getByTestId("match-deck-select")).toContainText("Drytron");
  await prepare?.();
  await page.getByTestId("match-mode-single-player").click();
  await page.getByTestId("harness-mode").click();
  await page.getByTestId("harness-deck").click();
  await page
    .locator(".neos-select-item-option:visible")
    .filter({ hasText: deck })
    .first()
    .click();
  await expect(page.getByTestId("harness-invite")).toBeEnabled();
  const cdp = await page.context().newCDPSession(page);
  const evaluate = async (expression: string) => {
    const { result, exceptionDetails } = await cdp.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    expect(exceptionDetails).toBeUndefined();
    return result.value;
  };
  const call = (method: string, ...args: unknown[]) =>
    evaluate(
      "window.neosAgent.opponent." +
        method +
        "(..." +
        JSON.stringify(args) +
        ")",
    );
  expect(await call("pending")).toBeNull();
  return {
    call,
    evaluate,
    async invite() {
      await page.getByTestId("harness-invite").click();
      const invitation = await call("pending");
      expect(invitation.inviteId).toBeTruthy();
      expect(await evaluate("window.neosAgent.getDeck('Drytron')")).toBeNull();
      const { sessionId } = await call("create", invitation.inviteId);
      expect(sessionId).toBeTruthy();
      expect(await call("create", invitation.inviteId)).toBeNull();
      expect(await call("pending")).toBeNull();
      expect(await call("deck", "wrong")).toBeNull();
      return (method: string, ...args: unknown[]) =>
        call(method, sessionId, ...args);
    },
  };
}
