// Run inside a fresh page before app code. Sample after a paint opportunity.
export function instrument() {
  localStorage.setItem("neos.deckTour.seen", "1");
  localStorage.setItem(
    "__neo_setting_config__",
    JSON.stringify({ animation: { enabled: true, speed: 0.7 } }),
  );
  performance.setResourceTimingBufferSize(2000);
  window.arm = (event, selector, waitForArt) => {
    window.latency = new Promise((resolve) => {
      window.addEventListener(
        event,
        (e) => {
          function check() {
            const node = document.querySelector(selector);
            const img = waitForArt && node?.querySelector("img");
            const rect = node?.getBoundingClientRect();
            if (
              !document.querySelector('[data-testid="route-veil"]') &&
              rect?.width &&
              rect.height &&
              rect.top < innerHeight &&
              rect.bottom > 0 &&
              (!waitForArt || img?.naturalWidth)
            ) {
              requestAnimationFrame(() =>
                resolve(performance.now() - e.timeStamp),
              );
            } else if (performance.now() - e.timeStamp > 5000) resolve(null);
            else requestAnimationFrame(check);
          }
          requestAnimationFrame(check);
        },
        { capture: true, once: true },
      );
    });
  };
}
