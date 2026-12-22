import type { Page } from "@playwright/test";
import { localReplayResources } from "../../helpers/localReplayResources";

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
