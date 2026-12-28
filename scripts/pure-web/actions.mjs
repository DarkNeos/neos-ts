// Run inside a fresh page before app code. Sample after a paint opportunity.
export function instrument() {
  localStorage.setItem("neos.deckTour.seen", "1");
  localStorage.setItem(
    "__neo_setting_config__",
    JSON.stringify({ animation: { enabled: true, speed: 0.7 } }),
  );
  performance.setResourceTimingBufferSize(2000);
  window.inView = (node) => {
    if (
      !node?.checkVisibility({
        opacityProperty: true,
        visibilityProperty: true,
      })
    )
      return false;
    const rect = node.getBoundingClientRect();
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      rect.top < innerHeight &&
      rect.bottom > 0 &&
      rect.left < innerWidth &&
      rect.right > 0
    );
  };
  window.arm = (event, selector, waitForArt) => {
    window.latency = new Promise((resolve) => {
      let frame;
      const timer = setTimeout(() => finish(null), 5000);
      function finish(value) {
        clearTimeout(timer);
        cancelAnimationFrame(frame);
        window.removeEventListener(event, onEvent, true);
        resolve(value);
      }
      function onEvent(e) {
        function check() {
          const node = document.querySelector(selector);
          const img = waitForArt && node?.querySelector("img");
          if (
            !document.querySelector('[data-testid="route-veil"]') &&
            window.inView(node) &&
            (!waitForArt ||
              (img?.complete &&
                img.naturalWidth &&
                img.currentSrc &&
                new URL(img.currentSrc).pathname.endsWith(
                  "/" + node.dataset.cardCode + ".webp",
                ) &&
                window.inView(img)))
          ) {
            if (waitForArt) window.artPath = new URL(img.currentSrc).pathname;
            frame = requestAnimationFrame(() =>
              finish(performance.now() - e.timeStamp),
            );
          } else frame = requestAnimationFrame(check);
        }
        frame = requestAnimationFrame(check);
      }
      window.addEventListener(event, onEvent, { capture: true, once: true });
    });
  };
}
