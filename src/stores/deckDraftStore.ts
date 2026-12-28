import { subscribe } from "valtio";
import YGOProDeck from "ygopro-deck-encode";

import { mgetDeck } from "@/api/mdproDeck";
import i18next from "@/infra/i18n";
import { editDeckStore, hasDeckEdits } from "@/ui/BuildDeck/store";
import {
  type EditingDeck,
  editingDeckToIDeck,
  iDeckToEditingDeck,
} from "@/ui/BuildDeck/utils";

import { DeckDraft } from "./deckDraft";
import {
  cloudDeckId,
  deckLibraryStore,
  localDeckId,
  upgradeReleasedCards,
} from "./deckLibraryStore";
import { deckStore } from "./deckStore";
import { initStore } from "./initStore";
import { personalCloudDeckStore } from "./personalCloudDeckStore";

export const deckDraftStore: DeckDraft<EditingDeck> = new DeckDraft({
  editor: {
    read: () => editingDeckToIDeck(editDeckStore),
    prepare: iDeckToEditingDeck,
    apply: (deck) => editDeckStore.set(deck),
    rename: (name) => {
      editDeckStore.deckName = name;
    },
    get edited() {
      const { entryId, deck } = deckDraftStore.state;
      return hasDeckEdits(
        editDeckStore,
        entryId.startsWith("cloud:") ? deck : undefined,
      );
    },
    set edited(value) {
      editDeckStore.edited = value;
    },
  },
  current: () => {
    const entry = deckLibraryStore.selectedEntry;
    const prefix = `cloud:${deckLibraryStore.accountId}:`;
    return {
      accountId: deckLibraryStore.accountId,
      entry: entry?.deck
        ? { id: entry.id, deck: entry.deck, cached: entry.cached }
        : undefined,
      deleted:
        (deckDraftStore.state.entryId.startsWith(prefix) &&
          personalCloudDeckStore.isDeleted(
            deckDraftStore.state.entryId.slice(prefix.length),
          )) ||
        (!deckDraftStore.state.saving &&
          deckDraftStore.state.entryId.startsWith("local:") &&
          !deckStore.get(deckDraftStore.state.entryId.slice(6))),
    };
  },
  upgrade: upgradeReleasedCards,
  confirmCloud: async (id) => {
    if (deckLibraryStore.selectedEntry?.id !== id) return;
    try {
      await personalCloudDeckStore.refresh();
      if (deckLibraryStore.selectedEntry?.id !== id) return;
      const record = deckLibraryStore.cloudDecks.find(
        (deck) => cloudDeckId(deckLibraryStore.accountId!, deck.deckId) === id,
      );
      if (!record) return;
      const confirmed = await personalCloudDeckStore.confirmForWrite(
        record.deckId,
      );
      if (confirmed && deckLibraryStore.selectedEntry?.id === id)
        return { id, cached: false, ...confirmed };
    } catch {
      // 离线或读取期间状态已变时，不能用展示缓存取得自动保存权限。
      return;
    }
  },
  select: (id) => deckLibraryStore.select(id),
  preview: async (id) => {
    const record = deckLibraryStore.cloudDecks.find(
      (deck) => deck.deckId === id,
    );
    if (record) {
      const entryId = cloudDeckId(deckLibraryStore.accountId!, id);
      const deck = await deckLibraryStore.select(entryId);
      if (!deck) throw new Error(i18next.t("Errors:Reselect"));
      return { id: entryId, deck };
    }
    const response = await mgetDeck(id);
    if (response.code !== 0 || response.data?.deckYdk === undefined)
      throw new Error(
        response.message?.trim() || i18next.t("BuildDeck:LoadDeckRetry"),
      );
    const cards = YGOProDeck.fromYdkString(
      response.data.deckYdk.replace(/\\r\\n|\\r|\\n/g, "\n"),
    );
    if (!cards.main.length && !cards.extra.length && !cards.side.length)
      throw new Error(i18next.t("Errors:NoContent"));
    return {
      id: "preview",
      deck: {
        deckName: response.data.deckName,
        main: [...cards.main],
        extra: [...cards.extra],
        side: [...cards.side],
      },
    };
  },
  save: async (source, deck) => {
    if (source.id.startsWith("cloud:")) {
      await deckLibraryStore.saveCloud(source.id, deck);
      return { id: source.id, deck };
    }
    if (source.id === "preview") return saveCopy(deck);
    const accountId = deckLibraryStore.accountId;
    if (
      !(await deckStore.update(
        source.deck.deckName,
        deck,
        source.id.startsWith("local:") ? source.deck : undefined,
      ))
    )
      throw new Error(i18next.t("Errors:Duplicate"));
    const id = localDeckId(deck.deckName);
    if (accountId !== deckLibraryStore.accountId) return { id, deck };
    deckLibraryStore.renameLocal(source.deck.deckName, deck.deckName);
    await deckLibraryStore.select(id);
    return { id, deck };
  },
  copy: saveCopy,
});

async function saveCopy(
  deck: Parameters<typeof deckLibraryStore.saveLocalCopy>[0],
) {
  const accountId = deckLibraryStore.accountId;
  const copy = await deckLibraryStore.saveLocalCopy(deck);
  const id = localDeckId(copy.deckName);
  if (accountId === deckLibraryStore.accountId)
    await deckLibraryStore.select(id);
  return { id, deck: copy };
}

const sync = () => {
  if (initStore.sqlite.progress === 1)
    void deckDraftStore.sync().catch(() => undefined);
};
subscribe(deckLibraryStore, sync);
subscribe(initStore.sqlite, sync);
