// Destroy the real inspection context before Chrome receives the binding reply.
import { chromium } from "playwright";

const launch = chromium.launch.bind(chromium);
chromium.launch = async (options) => {
  const browser = await launch(options);
  const newPage = browser.newPage.bind(browser);
  let opened = 0;
  browser.newPage = async (options) => {
    const page = await newPage(options);
    const attempt = ++opened;
    console.error("Inspection page", attempt);
    if (attempt === 2 && process.env.RELOAD_CASE === "changed") {
      await page.route("**/__yrp_checkpoint", (route) => {
        const sample = route.request().postDataJSON();
        if (sample.batch === -1) sample.coreState.players[0].life++;
        return route.fallback({ postData: JSON.stringify(sample) });
      });
    }
    const expose = page.exposeFunction.bind(page);
    let received = 0;
    page.exposeFunction = (name, fn) => {
      if (name !== "receiveNeos") return expose(name, fn);
      return expose(name, async (...args) => {
        const result = await fn(...args);
        if (
          ++received === 2 &&
          (attempt === 1 || process.env.RELOAD_CASE === "twice")
        )
          await page.reload({ waitUntil: "commit" });
        return result;
      });
    };
    return page;
  };
  return browser;
};
