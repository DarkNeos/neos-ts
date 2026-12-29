import { proxy, subscribe } from "valtio";

import type { Pool1103 } from "@/middleware/sqlite/format1103";

export const deckEnvironments = ["ocg", "tcg", "408", "1103"] as const;
export type DeckEnvironment = (typeof deckEnvironments)[number];
const STORAGE_KEY = "neos-banlist-selection";
let lastPreference: string | null = null;
interface BanlistPreference {
  environment: DeckEnvironment;
  selected: Record<DeckEnvironment, string>;
}

function loadPreference(): BanlistPreference {
  const defaults: BanlistPreference = {
    environment: "ocg",
    selected: { ocg: "", tcg: "", "408": "", "1103": "" },
  };
  try {
    lastPreference = localStorage.getItem(STORAGE_KEY);
    const saved = JSON.parse(lastPreference ?? "null");
    if (deckEnvironments.includes(saved?.environment))
      defaults.environment = saved.environment;
    for (const env of deckEnvironments)
      if (typeof saved?.selected?.[env] === "string")
        defaults.selected[env] = saved.selected[env];
    // 旧版把 OCG 和 TCG 放在一起，将已有的 TCG 选择移到对应环境。
    if (/\bTCG\b/i.test(defaults.selected.ocg)) {
      defaults.selected.tcg ||= defaults.selected.ocg;
      defaults.selected.ocg = "";
      if (defaults.environment === "ocg") defaults.environment = "tcg";
    }
  } catch {
    // 存储不可用或旧数据损坏时使用默认禁限表。
  }
  return defaults;
}

export const banlistStore = proxy({
  ...loadPreference(),
  revision: 0,
  // undefined while inactive or loading, null after a failed request.
  pool408: undefined as ReadonlySet<number> | null | undefined,
  pool1103: undefined as Pool1103 | undefined,
});

function savePreference() {
  try {
    const value = JSON.stringify({
      environment: banlistStore.environment,
      selected: banlistStore.selected,
    });
    localStorage.setItem(STORAGE_KEY, value);
    lastPreference = value;
  } catch {
    // 私密模式等环境仍可在本次会话中切换。
  }
}

// Loading a database is independent of changing a player's selection.
subscribe(banlistStore.selected, savePreference);

export function selectDeckEnvironment(environment: DeckEnvironment) {
  banlistStore.environment = environment;
  savePreference();
}

export function restoreDeckEnvironment(previous: DeckEnvironment) {
  banlistStore.environment = previous;
  // A failed download should only undo this tab's own saved selection.
  try {
    if (localStorage.getItem(STORAGE_KEY) === lastPreference) savePreference();
  } catch {
    // The local fallback still works when storage is unavailable.
  }
}
