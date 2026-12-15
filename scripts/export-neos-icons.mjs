import { writeFile } from "node:fs/promises";

import { chromium } from "@playwright/test";

const assets = new URL("../neos-assets/", import.meta.url);
const browser = await chromium.launch({ channel: "chrome" });

try {
  const page = await browser.newPage({ viewport: { width: 512, height: 512 } });
  await page.goto(new URL("neos-logo.svg", assets).href);
  const emblem = await page
    .locator("svg#emblem")
    .evaluate((svg) => new XMLSerializer().serializeToString(svg));
  await writeFile(new URL("neos-emblem.svg", assets), emblem + "\n");

  // Keep the crest inside the iOS corner mask. Export an opaque square.
  await page.goto("about:blank");
  const base64 = Buffer.from(emblem).toString("base64");
  await page.setContent(`
    <style>
      body {
        margin: 0;
        background: radial-gradient(ellipse at 32% 0%, #214995, #0a2050 48%, #050e26 92%);
        height: 100vh;
        display: grid;
        place-items: center;
      }
      img { width: 90%; }
    </style>
    <img src="data:image/svg+xml;base64,${base64}">
  `);
  await page.locator("img").evaluate((image) => image.decode());
  await writeFile(
    new URL("apple-touch-icon.png", assets),
    await page.screenshot(),
  );
} finally {
  await browser.close();
}
