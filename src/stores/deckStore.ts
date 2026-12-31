import { clear, createStore, del, promisifyRequest, values } from "idb-keyval";
import { proxy } from "valtio";

import i18next from "../infra/i18n.ts";
import {
  type CloudLink,
  deckVersion,
  type SyncOutcome,
} from "./localDeckSync.ts";
import { type NeosStore } from "./shared";

const IDB_NAME = "decks";
const deckIdb = createStore(IDB_NAME, IDB_NAME);

export interface IDeck {
  deckName: string;
  main: number[];
  extra: number[];
  side: number[];
}

export const emptyDeck: IDeck = { deckName: "", main: [], extra: [], side: [] };

interface StoredDeck extends IDeck {
  cloudLinks?: Record<number, CloudLink>;
  // An equal private copy covers this save without granting a writable ID.
  matchedAccounts?: number[];
}

function cards({ deckName, main, extra, side }: StoredDeck): IDeck {
  return { deckName, main, extra, side };
}

// The editor and exports never receive the private account links.
export async function pendingLocalDecks(userId: number) {
  const rows = await values<StoredDeck>(deckIdb);
  // A pending rename can leave the old name and cards online until its turn.
  const linkedIds = new Set<string>();
  for (const row of rows) {
    const link = row.cloudLinks?.[userId];
    if (link) linkedIds.add(link.deckId);
  }
  return rows.flatMap((row) => {
    const link = row.cloudLinks?.[userId];
    return link?.status === "synced" || row.matchedAccounts?.includes(userId)
      ? []
      : [{ deck: cards(row), link, linkedIds }];
  });
}

export function changeCloudLink(
  deck: IDeck,
  userId: number,
  expected: CloudLink | undefined,
  next: CloudLink | "matched",
): Promise<boolean> {
  return deckIdb("readwrite", async (store) => {
    const row = await promisifyRequest<StoredDeck | undefined>(
      store.get(deck.deckName),
    );
    const link = row?.cloudLinks?.[userId];
    if (
      !row ||
      row.matchedAccounts?.includes(userId) ||
      deckVersion(row) !== deckVersion(deck) ||
      link?.deckId !== expected?.deckId ||
      link?.status !== expected?.status ||
      link?.revision !== expected?.revision
    )
      return false;
    if (next === "matched") {
      if (link) return false;
      (row.matchedAccounts ??= []).push(userId);
    } else if (link) {
      // A second tab may be taking over while the creator is about to cancel.
      // Mark the reservation before a retry can send, in the same transaction.
      if (link.status !== "reserved" || link.adopted) return true;
      link.adopted = true;
    } else {
      // A failed upload can still own an ID absent from the server list.
      const all = await promisifyRequest<StoredDeck[]>(store.getAll());
      if (all.some((item) => item.cloudLinks?.[userId]?.deckId === next.deckId))
        throw new Error(i18next.t("Errors:MissingId"));
      row.cloudLinks ??= {};
      row.cloudLinks[userId] = next;
    }
    store.put(row, deck.deckName);
    await promisifyRequest(store.transaction);
    return true;
  });
}

/** Return false when a newer local version still needs to be sent. */
export function finishLocalDeckSync(
  deck: IDeck,
  userId: number,
  deckId: string,
  outcome: SyncOutcome,
  revision?: number,
): Promise<boolean> {
  return deckIdb("readwrite", async (store) => {
    let row = await promisifyRequest<StoredDeck | undefined>(
      store.get(deck.deckName),
    );
    // A rename can move the link while the request is in flight.
    if (row?.cloudLinks?.[userId]?.deckId !== deckId) {
      const all = await promisifyRequest<StoredDeck[]>(store.getAll());
      row = all.find((item) => item.cloudLinks?.[userId]?.deckId === deckId);
    }
    const link = row?.cloudLinks?.[userId];
    if (!row?.cloudLinks || !link) return true; // Local copy deleted.
    const latest = deckVersion(row) === deckVersion(deck);
    if (outcome === "unsent") {
      // A list refresh or account change invalidated creation during reservation.
      if (link.status !== "reserved" || link.adopted) return true;
      delete row.cloudLinks[userId];
    } else if (!latest) {
      // Even if the newer response is still in flight, the obsolete write
      // could have reached the server last. Only a later pass can clear it.
      link.revision = (link.revision ?? 0) + 1;
      if (outcome === "synced" || link.status === "synced")
        link.status = "changed";
    } else {
      if (outcome === "uncertain") return true;
      if (revision !== link.revision) return link.status === "synced";
      delete link.adopted;
      link.status = "synced";
    }
    store.put(row, row.deckName);
    await promisifyRequest(store.transaction);
    return latest;
  });
}

async function writeDeck(
  deck: IDeck,
  previousName?: string,
  expected?: IDeck,
): Promise<boolean> {
  const name = deck.deckName;
  const expectedVersion = expected && deckVersion(expected);
  // 云卡组可能来自 Valtio；IndexedDB 只能保存普通数据，副本也不能共享原卡组的数组。
  const saved = {
    deckName: name,
    main: [...deck.main],
    extra: [...deck.extra],
    side: [...deck.side],
  };
  try {
    const committed = await deckIdb("readwrite", async (store) => {
      // 比对磁盘上的原件并在同一事务写入，避免覆盖其他页面刚保存的卡组。
      let row: StoredDeck = saved;
      if (previousName !== undefined) {
        const current = await promisifyRequest<StoredDeck | undefined>(
          store.get(previousName),
        );
        if (
          expectedVersion &&
          (!current || deckVersion(current) !== expectedVersion)
        )
          throw new Error(i18next.t("Errors:LocalChanged"));
        if (current) {
          if (deckVersion(current) === deckVersion(saved)) {
            row = current;
          } else if (current.cloudLinks) {
            for (const link of Object.values(current.cloudLinks)) {
              // Restoring an earlier set of cards is still a new local save.
              link.revision = (link.revision ?? 0) + 1;
              if (link.status === "synced") link.status = "changed";
            }
            row = { ...saved, cloudLinks: current.cloudLinks };
          }
        }
      }
      if (name !== previousName && deckStore.get(name)) return false;
      const write =
        name === previousName ? store.put(row, name) : store.add(row, name);
      if (previousName !== undefined && name !== previousName)
        store.delete(previousName);
      await Promise.all([
        promisifyRequest(write),
        promisifyRequest(store.transaction),
      ]);
      return true;
    });
    if (!committed) return false;
  } catch (error) {
    if (error instanceof DOMException && error.name === "ConstraintError")
      return false;
    throw error;
  }
  const index = deckStore.decks.findIndex((d) => d.deckName === previousName);
  if (index === -1) deckStore.decks.push(saved);
  else deckStore.decks[index] = saved;
  if (deckStore.selectedDeckName === previousName)
    deckStore.selectedDeckName = name;
  ++deckStore.savedRevision;
  return true;
}

export const deckStore = proxy({
  decks: [] as IDeck[],
  savedRevision: 0,
  selectedDeckName: "",

  get selectedDeck(): IDeck | undefined {
    return deckStore.get(deckStore.selectedDeckName) ?? deckStore.decks[0];
  },

  get(deckName: string) {
    return deckStore.decks.find((deck) => deck.deckName === deckName);
  },

  update(deckName: string, deck: IDeck, expected?: IDeck): Promise<boolean> {
    return writeDeck(deck, deckName, expected);
  },

  add(deck: IDeck): Promise<boolean> {
    return writeDeck(deck);
  },

  async delete(deckName: string): Promise<boolean> {
    const index = deckStore.decks.findIndex(
      (deck) => deck.deckName === deckName,
    );
    if (index === -1) return false;
    deckStore.decks.splice(index, 1);
    await del(deckName, deckIdb);
    return true;
  },

  async initialize() {
    deckStore.decks = (await values<StoredDeck>(deckIdb)).map(cards);
    ++deckStore.savedRevision;
    if (!deckStore.decks.length) {
      // 给玩家预设了几套卡组，一旦idb为空，就会给玩家添加这几套卡组
      const PRESET_DECKS: Record<string, { default: Omit<IDeck, "deckName"> }> =
        import.meta.glob("/neos-assets/structure-decks/*.ydk", {
          eager: true,
        });
      for (const key in PRESET_DECKS) {
        const deck = PRESET_DECKS[key].default;
        const deckName =
          key.split("/").pop()?.split(".").slice(0, -1).join(".") ??
          "undefined"; // 从路径解析文件名
        await deckStore.add({ ...deck, deckName });
      }
    }
  },
  async reset() {
    deckStore.decks = [];
    deckStore.selectedDeckName = "";
    await clear(deckIdb);
  },
}) satisfies NeosStore;
