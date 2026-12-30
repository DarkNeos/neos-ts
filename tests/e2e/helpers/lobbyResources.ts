import { expect, type Page } from "@playwright/test";
import { localReplayResources } from "../../helpers/localReplayResources";

// Lobby workflows that assume no visible guide use a returning profile.
export async function returningLobby({ page }: { page: Page }) {
  await page.addInitScript(() =>
    localStorage.setItem("neos.matchTour.seen", "1"),
  );
}

export async function mockLobbyResources(page: Page) {
  const { databases } = await localReplayResources();
  await page.route("**/version.txt", (route) => route.fulfill({ body: "1" }));
  await page.route(/\.cdb(?:\?.*)?$/, (route) =>
    route.fulfill({
      body: Buffer.from(
        route.request().url().includes("test-release")
          ? databases.preRelease
          : databases.release,
      ),
    }),
  );
  await page.route("**/*.conf", (route) => route.fulfill({ body: "" }));
  await page.route(/\/test-release-v2\.json(?:\?.*)?$/, (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/api/mdpro3/**", (route) =>
    route.fulfill({
      json: {
        code: 0,
        data: route.request().url().includes("/deck/list")
          ? { records: [], total: 0 }
          : [],
      },
    }),
  );
}

export async function mockLobbySignIn(page: Page) {
  // Simulate the provider returning a test identity through the regular SSO callback.
  const user = new URLSearchParams({
    id: "12345",
    external_id: "12345",
    username: "lobby-test",
    name: "Lobby test",
    token: "fixture",
  });
  await page.route("https://accounts.moecube.com/signin?*", async (route) => {
    const payload = new URL(route.request().url()).searchParams.get("sso")!;
    const callback = new URL(
      new URLSearchParams(Buffer.from(payload, "base64").toString()).get(
        "return_sso_url",
      )!,
    );
    expect(callback.origin).toBe(new URL(page.url()).origin);
    expect(callback.pathname).toBe("/match/");
    callback.searchParams.set(
      "sso",
      Buffer.from(user.toString()).toString("base64"),
    );
    await route.fulfill({ status: 302, headers: { location: callback.href } });
  });
}
