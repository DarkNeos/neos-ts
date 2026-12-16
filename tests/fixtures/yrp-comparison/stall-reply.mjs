// Lose the second binding reply only after the real callback wrote the board.
import { chromium } from "playwright";

const launch = chromium.launch.bind(chromium);
chromium.launch = async (options) => {
  const browser = await launch(options);
  const newPage = browser.newPage.bind(browser);
  browser.newPage = async (options) => {
    const page = await newPage(options);
    const expose = page.exposeFunction.bind(page);
    let received = 0;
    page.exposeFunction = (name, fn) => {
      if (name !== "receiveNeos") return expose(name, fn);
      return expose(name, async (...args) => {
        const result = await fn(...args);
        if (++received === 2) {
          console.error("Withheld reply for record", args[0]);
          await new Promise(() => {});
        }
        return result;
      });
    };
    return page;
  };
  return browser;
};
