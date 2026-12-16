// Loaded only in the shutdown regression child process.
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const launch = chromium.launch.bind(chromium);
chromium.launch = async (options) => {
  const browser = await launch(options);
  const close = browser.close.bind(browser);
  browser.close = async () => {
    const output = process.argv[process.argv.indexOf("--output") + 1];
    const report = JSON.parse(readFileSync(output, "utf8"));
    console.error("Report at browser close:", report.result);
    setInterval(() => {}, 1000);
    await close();
    await new Promise(() => {});
  };
  return browser;
};
