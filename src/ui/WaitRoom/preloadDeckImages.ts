import type { IDeck } from "@/stores/deckStore";

// Resolve cards on demand so entering the room only needs two lookups.
export function preloadDeckImages(
  deck: Pick<IDeck, "main" | "extra">,
  resolve: (code: number) => string | undefined,
  isCurrent: () => boolean,
) {
  const codes = [...new Set([...deck.main, ...deck.extra])];
  const seen = new Set<string>();
  const pending = new Set<HTMLImageElement>();
  let index = 0;

  function next() {
    if (!isCurrent()) return;
    while (index < codes.length) {
      const code = codes[index++];
      if (!Number.isSafeInteger(code) || code <= 0) continue;
      const url = resolve(code);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      const image = new Image();
      pending.add(image);
      image.fetchPriority = "low";
      image.onload = image.onerror = () => {
        if (pending.delete(image)) next();
      };
      image.src = url;
      return;
    }
  }

  next();
  next();
  return (keepInFlight = false) => {
    for (const image of pending) {
      image.onload = image.onerror = null;
      if (!keepInFlight) image.removeAttribute("src");
    }
    pending.clear();
  };
}
