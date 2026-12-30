// Use the same preference for guests and signed-in players on this browser.
export function createTourPreference(seenKey: string) {
  let shownInDocument = false;

  function hasSeen() {
    if (shownInDocument) return true;
    try {
      if (localStorage.getItem(seenKey) === "1") return true;
    } catch {
      // Storage permissions can differ between local and session storage.
    }
    try {
      return sessionStorage.getItem(seenKey) === "1";
    } catch {
      return false;
    }
  }

  function remember() {
    if (shownInDocument) return;
    shownInDocument = true;
    try {
      localStorage.setItem(seenKey, "1");
    } catch {
      try {
        sessionStorage.setItem(seenKey, "1");
      } catch {
        // The in-memory flag still covers navigation within the same document.
      }
    }
  }
  return { hasSeen, remember };
}
