export function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator && Boolean(navigator.standalone))
  );
}

export function isMobileSafari({
  userAgent,
  maxTouchPoints,
}: Pick<Navigator, "userAgent" | "maxTouchPoints">) {
  // iPadOS requests desktop sites with a Mac user agent by default.
  const ios =
    /\b(iPhone|iPad|iPod)\b/.test(userAgent) ||
    (userAgent.includes("Macintosh") && maxTouchPoints > 1);
  // iOS browsers and embedded web views can include the Safari token too.
  return (
    ios &&
    /\) Version\/[\d.]+ (?:Mobile\/[\w.]+ )?Safari\/[\d.]+$/.test(userAgent)
  );
}
