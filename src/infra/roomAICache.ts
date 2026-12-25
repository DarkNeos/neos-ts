interface SavedMenu {
  key: string;
  savedAt: number;
  titles: string[];
}

const storageKey = "neos-room-ai-v1";
const menuLimit = 8;
const menuLifetime = 24 * 60 * 60 * 1000;

// A custom path or query may contain private parameters. Use the complete
// normalized endpoint for isolation without persisting its text in a key.
export async function menuCacheKey(url: string) {
  try {
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(url),
    );
    return btoa(String.fromCharCode(...new Uint8Array(digest)));
  } catch {
    // Web Crypto is unavailable on some non-secure preview origins.
    return undefined;
  }
}

function freshMenus(): SavedMenu[] {
  try {
    const now = Date.now();
    const data: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    if (!Array.isArray(data)) return [];
    return data
      .slice(0, menuLimit)
      .filter(
        (entry: SavedMenu) =>
          typeof entry?.key === "string" &&
          Number.isSafeInteger(entry.savedAt) &&
          entry.savedAt <= now &&
          now - entry.savedAt < menuLifetime &&
          Array.isArray(entry.titles) &&
          entry.titles.length > 0 &&
          entry.titles.every((title) => typeof title === "string"),
      );
  } catch {
    // A corrupt or unavailable cache is a miss.
    return [];
  }
}

export function readMenu(key: string) {
  return freshMenus().find((entry) => entry.key === key)?.titles;
}

export function saveMenu(key: string, titles: string[]) {
  // Read again after the network request to retain updates from other rooms.
  const menus = freshMenus().filter((entry) => entry.key !== key);
  menus.unshift({ key, savedAt: Date.now(), titles });
  try {
    localStorage.setItem(storageKey, JSON.stringify(menus.slice(0, menuLimit)));
  } catch {
    // Storage limits must not prevent using a successful server response.
  }
}
