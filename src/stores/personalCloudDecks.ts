import { proxy } from "valtio";
import YGOProDeck from "ygopro-deck-encode";

import {
  DEFAULT_DECK_CASE,
  type MdproDeck,
  type MdproResp,
} from "../api/mdproDeck/schema.ts";
import {
  hasCompleteCardSections,
  updateCloudDeckYdk,
} from "../api/mdproDeck/ydk.ts";
import i18next from "../infra/i18n.ts";
import type { IDeck } from "./deckStore";
import { type CloudLink, deckVersion } from "./localDeckSync.ts";
import type { DeckAccount } from "./onlineDecks";

// sync/single 会回写这些字段。列表摘要可以省略其中一部分，省略不等于已清空。
const writeKeys = [
  "deckName",
  "deckYdk",
  "deckType",
  "deckCase",
  "deckProtector",
  "deckCoverCard1",
  "deckCoverCard2",
  "deckCoverCard3",
] as const;
type WriteFields = Partial<Pick<MdproDeck, (typeof writeKeys)[number]>>;
function writeFields(deck: MdproDeck): WriteFields {
  return Object.fromEntries(
    writeKeys
      .filter((key) => deck[key] !== undefined)
      .map((key) => [key, deck[key]]),
  );
}
function differs(expected: WriteFields, actual: MdproDeck) {
  return writeKeys.some(
    (key) => expected[key] !== undefined && expected[key] !== actual[key],
  );
}

export interface CloudDeckRecord extends MdproDeck {
  content?: IDeck;
  /** true 需要拉取详情，false 已核实；未设置时可先展示缓存，等待列表刷新。 */
  needsRefresh?: boolean;
  /** 列表可以省略日期，仍保留已读到的最高版本用于核对下一份详情。 */
  knownUpdateDate?: number;
  /** 详情需要核对的写入字段。后续摘要省略卡表或外观时，仍保留已知值。 */
  verifyAgainst?: WriteFields;
}

export interface ConfirmedCloudDeck {
  deck: IDeck;
  saveUpgrade(deck: IDeck): Promise<void>;
}

export interface PersonalCloudDeckDependencies {
  list(account: DeckAccount): Promise<MdproResp<MdproDeck[]>>;
  detail(account: DeckAccount, id: string): Promise<MdproResp<MdproDeck>>;
  save(
    account: DeckAccount,
    deck: MdproDeck,
  ): Promise<MdproResp<"true" | "false">>;
  delete(account: DeckAccount, id: string): Promise<MdproResp<number>>;
  cache: {
    read(userId: number): Promise<CloudDeckRecord[] | undefined>;
    update(
      userId: number,
      change: (decks: CloudDeckRecord[]) => CloudDeckRecord[],
    ): Promise<void>;
  };
}

function parseDeck(deck: MdproDeck, forSync = false): IDeck | undefined {
  if (typeof deck.deckYdk !== "string") return;
  const ydk = deck.deckYdk.replace(/\\r\\n|\\r|\\n|\r\n?/g, "\n");
  // The YDK reader accepts arbitrary text as an empty deck. A summary
  // without a recognizable card section must be resolved before syncing.
  if (forSync && !hasCompleteCardSections(ydk)) return;
  const content = YGOProDeck.fromYdkString(ydk);
  return {
    deckName: deck.deckName,
    main: [...content.main],
    extra: [...content.extra],
    side: [...content.side],
  };
}

function conflictsWithCopy(prior: CloudDeckRecord, next: MdproDeck) {
  const known = prior.knownUpdateDate ?? prior.deckUpdateDate;
  if (known !== undefined) {
    if (next.deckUpdateDate === undefined || next.deckUpdateDate < known)
      return true;
    if (next.deckUpdateDate > known) return false;
  }
  if (
    prior.deckName !== next.deckName ||
    !!prior.isPublic !== !!next.isPublic ||
    !!prior.isDelete !== !!next.isDelete
  )
    return true;
  if (!prior.needsRefresh && prior.deckYdk === next.deckYdk) return false;
  // A newer summary can retain an old YDK for display only.
  const before = parseDeck(
    prior.needsRefresh
      ? { ...prior, deckYdk: prior.verifyAgainst?.deckYdk }
      : prior,
    true,
  );
  const after = parseDeck(next, true);
  return !!before && !!after && deckVersion(before) !== deckVersion(after);
}

/** 个人云卡组的记录、账号归属、确认删除和离线缓存由同一处管理。 */
export class PersonalCloudDecks {
  readonly state = proxy({
    accountId: undefined as number | undefined,
    decks: [] as CloudDeckRecord[],
    loading: false,
    restoring: false,
    error: "",
  });
  private account?: DeckAccount;
  private initialized = false;
  private session = 0;
  private revision = 0;
  private ready?: Promise<void>;
  private reading?: Promise<void>;
  private details = new Map<
    string,
    { result: Promise<IDeck>; forWrite: boolean }
  >();
  private detailReads = new WeakMap<CloudDeckRecord, object>();
  private deletions = new Map<string, Promise<void>>();
  private saving = new Set<string>();
  private deleted = new Set<string>();
  // 列表暂时漏项不代表卡组降版。只在本次登录内保留核对依据，缺席的卡组不会展示。
  private knownDecks = new Map<string, CloudDeckRecord>();
  // Even foreign IDs seen in a list are unavailable as new write targets.
  private observedIds = new Set<string>();

  // Names identify possible copies to recheck, never proof of a match.
  // A conflict can span a rename, so the revision belongs to the ID alone.
  private copyHistory = new Map<
    string,
    { names: Set<string>; latest: MdproDeck; disputed?: boolean }
  >();

  private observeCopy(item: MdproDeck, refreshed = false) {
    if (!item.deckId?.trim()) return;
    let history = this.copyHistory.get(item.deckId);
    if (!history) {
      history = { names: new Set(), latest: item };
      this.copyHistory.set(item.deckId, history);
    }
    if (!item.isPublic && !item.isDelete) history.names.add(item.deckName);
    const prior = history.latest;
    if (prior === item || this.belowCopyRevision(item)) return;
    // Keep one real record at the highest revision, including its flags
    // and cards. A partial row cannot erase a full card list at that date.
    if (item.deckUpdateDate !== prior.deckUpdateDate) {
      history.latest = item;
      history.disputed = false;
      return;
    }
    if (refreshed) {
      // Public/deleted summaries settle eligibility without card data.
      if (item.isPublic || item.isDelete || parseDeck(item, true)) {
        history.latest = item;
        history.disputed = false;
      }
      return;
    }
    if (conflictsWithCopy(prior, item)) {
      if (
        (!prior.isPublic && !prior.isDelete) ||
        (!item.isPublic && !item.isDelete)
      )
        history.disputed = true;
      return;
    }
    if (
      prior.deckYdk !== item.deckYdk &&
      !parseDeck(prior, true) &&
      parseDeck(item, true)
    )
      history.latest = item;
  }

  private belowCopyRevision(item: MdproDeck) {
    const floor = this.copyHistory.get(item.deckId)?.latest.deckUpdateDate;
    return (
      floor !== undefined &&
      (item.deckUpdateDate === undefined || item.deckUpdateDate < floor)
    );
  }

  // Observe the whole response before checking any individual copy or
  // proposed ID. Rows later in this batch may have no other evidence.
  private observeList(
    owner: DeckAccount,
    list: MdproDeck[],
    refreshed = false,
  ) {
    const groups = new Map<string, MdproDeck[]>();
    for (const item of list) {
      if (item.deckId?.trim()) this.observedIds.add(item.deckId);
      if (item.userId !== owner.id) continue;
      this.observeCopy(item, refreshed);
      const group = groups.get(item.deckId);
      if (group) group.push(item);
      else groups.set(item.deckId, [item]);
    }
    for (const [id, group] of groups) {
      const history = this.copyHistory.get(id);
      if (!history || (group.length === 1 && !history.disputed)) continue;
      const latest = group.filter((item) => !this.belowCopyRevision(item));
      const reference =
        latest.find((item) => parseDeck(item, true)) ?? latest[0];
      if (!reference) continue;
      if (
        latest.some((item) => !item.isPublic && !item.isDelete) &&
        latest.some((item) => conflictsWithCopy(reference, item))
      )
        history.disputed = true;
      else if (
        refreshed &&
        (reference.isPublic || reference.isDelete || parseDeck(reference, true))
      )
        history.disputed = false;
    }
    return groups;
  }

  private dependencies: PersonalCloudDeckDependencies;

  constructor(dependencies: PersonalCloudDeckDependencies) {
    this.dependencies = dependencies;
  }

  matches(account?: DeckAccount) {
    return (
      account?.id === this.account?.id && account?.token === this.account?.token
    );
  }

  isDeleted(deckId: string, userId = this.state.accountId) {
    return this.deleted.has(`${userId}:${deckId}`);
  }

  hasConfirmedContent(deck: CloudDeckRecord): boolean {
    return (
      !this.state.restoring &&
      !this.state.loading &&
      deck.needsRefresh === false
    );
  }

  setAccount(next?: DeckAccount): Promise<void> {
    if (this.initialized && this.matches(next))
      return this.ready ?? Promise.resolve();
    this.initialized = true;
    const session = ++this.session;
    ++this.revision;
    this.account = next ? { ...next } : undefined;
    this.reading = undefined;
    this.details.clear();
    this.knownDecks.clear();
    this.observedIds.clear();
    this.copyHistory.clear();
    Object.assign(this.state, {
      accountId: next?.id,
      decks: [],
      loading: false,
      restoring: !!next,
      error: "",
    });
    this.ready = (async () => {
      if (!next) return;
      const cached = await this.dependencies.cache
        .read(next.id)
        .catch(() => undefined);
      if (session !== this.session) return;
      if (cached)
        this.state.decks = cached
          .filter((deck) => !this.isDeleted(deck.deckId, next.id))
          .map((deck) => ({
            ...deck,
            needsRefresh: deck.needsRefresh || undefined,
          }));
      this.state.restoring = false;
      await this.refresh();
    })();
    return this.ready;
  }

  refresh(expected?: DeckAccount): Promise<void> {
    if (expected && !this.matches(expected))
      return Promise.reject(new Error(i18next.t("Errors:Reload")));
    if (this.state.restoring && this.ready) return this.ready;
    if (this.reading) return this.reading;
    const owner = this.account;
    if (!owner) return Promise.resolve();
    const session = this.session;
    const revision = ++this.revision;
    this.state.loading = true;
    this.state.error = "";
    // 新列表返回前，旧原文仅供展示；刷新失败也不会把旧卡组自动写回。
    for (const deck of this.state.decks)
      if (deck.needsRefresh === false) deck.needsRefresh = undefined;
    const operation = (async () => {
      const response = await this.dependencies.list(owner);
      if (session !== this.session || revision !== this.revision) return;
      if (response.code !== 0 || !response.data)
        throw new Error(
          response.message?.trim() || i18next.t("Errors:Refresh"),
        );
      for (const deck of this.state.decks)
        this.knownDecks.set(deck.deckId, deck);
      this.observeList(owner, response.data, true);
      const liveDates = new Map<string, number>();
      for (const deck of response.data) {
        if (deck.userId !== owner.id) continue;
        if (!deck.isDelete)
          liveDates.set(
            deck.deckId,
            Math.max(
              liveDates.get(deck.deckId) ?? -Infinity,
              deck.deckUpdateDate ?? Infinity,
            ),
          );
      }
      for (const deck of response.data) {
        // Only a strictly newer deletion can override a live row in this list.
        const liveDate = liveDates.get(deck.deckId);
        if (
          deck.userId !== owner.id ||
          !deck.isDelete ||
          (liveDate !== undefined &&
            (deck.deckUpdateDate === undefined ||
              deck.deckUpdateDate <= liveDate)) ||
          this.belowCopyRevision(deck)
        )
          continue;
        const cached = this.knownDecks.get(deck.deckId);
        const knownDate = cached?.knownUpdateDate ?? cached?.deckUpdateDate;
        if (
          deck.deckUpdateDate === undefined ||
          knownDate === undefined ||
          deck.deckUpdateDate >= knownDate
        )
          this.deleted.add(`${owner.id}:${deck.deckId}`);
      }
      this.state.decks = response.data
        .filter(
          (deck) =>
            deck.userId === owner.id &&
            !deck.isDelete &&
            !this.isDeleted(deck.deckId, owner.id),
        )
        .map((deck) => {
          const cached = this.knownDecks.get(deck.deckId);
          const knownDate = cached?.knownUpdateDate ?? cached?.deckUpdateDate;
          // 列表和详情可能不同步。已见过新版时，旧列表即使包含完整卡组也不能授权写回。
          if (
            cached &&
            knownDate !== undefined &&
            deck.deckUpdateDate !== undefined &&
            deck.deckUpdateDate < knownDate
          )
            return {
              ...cached,
              needsRefresh: true,
              verifyAgainst: cached.verifyAgainst ?? writeFields(cached),
            };
          const content = parseDeck(deck);
          const unordered =
            knownDate === undefined ||
            deck.deckUpdateDate === undefined ||
            deck.deckUpdateDate === knownDate;
          let verifyAgainst: WriteFields | undefined;
          if (!content) {
            const prior =
              cached && unordered
                ? cached.verifyAgainst ??
                  (cached.needsRefresh !== true
                    ? writeFields(cached)
                    : undefined)
                : undefined;
            verifyAgainst = { ...prior, ...writeFields(deck) };
          } else if (
            cached &&
            unordered &&
            (cached.verifyAgainst ||
              differs(writeFields(cached), deck) ||
              differs(writeFields(deck), cached))
          ) {
            verifyAgainst = writeFields(deck);
          }
          return {
            ...cached,
            ...deck,
            deckUpdateDate: deck.deckUpdateDate,
            knownUpdateDate: deck.deckUpdateDate ?? knownDate,
            verifyAgainst,
            deckYdk: deck.deckYdk ?? cached?.deckYdk,
            content:
              content ??
              (cached?.content
                ? { ...cached.content, deckName: deck.deckName }
                : undefined),
            needsRefresh:
              !content ||
              verifyAgainst !== undefined ||
              (knownDate !== undefined && deck.deckUpdateDate === undefined),
          };
        });
      await this.persist(owner.id);
    })()
      .catch((error) => {
        if (session === this.session && revision === this.revision)
          this.state.error =
            error instanceof Error
              ? error.message
              : i18next.t("Errors:RefreshNetwork");
        throw error;
      })
      .finally(() => {
        if (this.reading === operation) this.reading = undefined;
        if (session === this.session && revision === this.revision)
          this.state.loading = false;
      });
    this.reading = operation;
    return operation;
  }

  resolve(deckId: string): Promise<IDeck> {
    return this.readDetail(deckId);
  }

  async confirmForWrite(
    deckId: string,
  ): Promise<ConfirmedCloudDeck | undefined> {
    let verified: ConfirmedCloudDeck | undefined;
    await this.readDetail(deckId, (result) => {
      verified = result;
    });
    return verified;
  }

  private readDetail(
    deckId: string,
    confirm?: (result: ConfirmedCloudDeck) => void,
  ): Promise<IDeck> {
    const owner = this.account;
    const record = this.state.decks.find((deck) => deck.deckId === deckId);
    if (!owner || !record)
      return Promise.reject(new Error(i18next.t("Errors:Unavailable")));
    const session = this.session;
    const revision = this.revision;
    const pending = this.details.get(deckId);
    if (pending) {
      // 普通读取可以等待同一次详情。写前确认则排在它后面，重新从服务器取得独立响应。
      if (!confirm) {
        if (!pending.forWrite) return pending.result;
        // 写前核对必须拒绝失败，单纯查看仍可使用同一账号下当前记录的缓存。
        return pending.result.catch((error) => {
          const current = this.state.decks.find(
            (deck) => deck.deckId === deckId,
          );
          if (session === this.session && current?.content)
            return current.content;
          throw error;
        });
      }
      return pending.result
        .catch(() => undefined)
        .then(() => {
          if (session !== this.session || revision !== this.revision)
            throw new Error(i18next.t("Errors:ListUpdated"));
          return this.readDetail(deckId, confirm);
        });
    }
    if (confirm) {
      // 整副写回前再取独立详情。列表即便含有所有卡，也可能落后于改名、分组或外观修改。
      record.verifyAgainst ??= writeFields(record);
      record.needsRefresh = true;
    }
    if (record.content && !record.needsRefresh)
      return Promise.resolve(record.content);
    const expected = record.verifyAgainst && { ...record.verifyAgainst };
    const token = {};
    this.detailReads.set(record, token);
    const operation = (async () => {
      const response = await this.dependencies.detail(owner, deckId);
      if (session !== this.session)
        throw new Error(i18next.t("Errors:Account"));
      const current = this.state.decks.find((deck) => deck.deckId === deckId);
      if (!current) throw new Error(i18next.t("Errors:Unavailable"));
      // 详情也可能在一次列表刷新开始后、列表替换记录前发出。版本号相同仍须核对原记录。
      if (revision !== this.revision || current !== record) {
        if (!confirm && current.content) return current.content;
        throw new Error(i18next.t("Errors:ListUpdated"));
      }
      if (response.code !== 0 || !response.data)
        throw new Error(
          response.message?.trim() || i18next.t("BuildDeck:LoadDeckRetry"),
        );
      const detail = response.data;
      if (detail.userId !== owner.id || detail.deckId !== deckId)
        throw new Error(i18next.t("Errors:Unavailable"));
      const knownDate = current.knownUpdateDate ?? current.deckUpdateDate;
      if (
        detail.deckUpdateDate !== undefined &&
        knownDate !== undefined &&
        detail.deckUpdateDate < knownDate
      )
        throw new Error(i18next.t("Errors:Stale"));
      // 即使缺少可比较的摘要日期，已观察到的详情版本仍是后续读取的下限。
      if (detail.deckUpdateDate !== undefined)
        current.knownUpdateDate = detail.deckUpdateDate;
      if (detail.isDelete) {
        // 详情已确认删除，不能让随后返回的旧列表把卡组重新加入本次会话。
        this.deleted.add(`${owner.id}:${deckId}`);
        this.state.decks = this.state.decks.filter(
          (deck) => deck.deckId !== deckId,
        );
        await this.persist(owner.id);
        throw new Error(i18next.t("Errors:Unavailable"));
      }
      const content = parseDeck(detail);
      if (!content) throw new Error(i18next.t("Errors:NoContent"));
      // 名称冲突时只有明确较新的详情可以改名。不确定的内容允许查看，但不能自动保存。
      const newer =
        detail.deckUpdateDate !== undefined &&
        current.deckUpdateDate !== undefined &&
        detail.deckUpdateDate > (knownDate ?? current.deckUpdateDate);
      if (
        (!newer &&
          (detail.deckName !== current.deckName ||
            (expected && differs(expected, detail)))) ||
        (knownDate !== undefined && detail.deckUpdateDate === undefined) ||
        (confirm &&
          writeKeys.some(
            (key) => current[key] !== undefined && detail[key] === undefined,
          )) ||
        (expected &&
          writeKeys.some(
            (key) => expected[key] !== undefined && detail[key] === undefined,
          ))
      ) {
        // 名称也可能是唯一冲突。下一份同版本的完整列表仍须与详情核对。
        current.verifyAgainst ??= writeFields(current);
        current.needsRefresh = true;
        // 允许展示同名的候选内容。保留核对原文，下一次摘要或重试仍不能把它当作已确认版本。
        if (!current.content || detail.deckName === current.deckName) {
          // 手动保存沿用所展示详情的分组与外观。列表的名称、版本及核对原文仍保持不变。
          const { deckName, deckUpdateDate } = current;
          Object.assign(current, detail, {
            deckName,
            deckUpdateDate,
            content: { ...content, deckName },
          });
        }
        throw new Error(i18next.t("Errors:Version"));
      }
      Object.assign(current, detail, {
        content,
        knownUpdateDate: detail.deckUpdateDate ?? knownDate,
        verifyAgainst: undefined,
        needsRefresh: false,
      });
      const baseline = current.content!;
      const original = { ...detail };
      const isCurrent = () =>
        session === this.session &&
        revision === this.revision &&
        this.detailReads.get(current) === token &&
        this.state.decks.find((deck) => deck.deckId === deckId) === current &&
        current.content === baseline &&
        this.hasConfirmedContent(current);
      await this.persist(owner.id);
      if (session !== this.session)
        throw new Error(i18next.t("Errors:Account"));
      if (revision !== this.revision || !this.state.decks.includes(current)) {
        const selected = this.state.decks.find(
          (deck) => deck.deckId === deckId,
        );
        if (!confirm && selected?.content) return selected.content;
        throw new Error(i18next.t("Errors:ListUpdated"));
      }
      if (confirm && isCurrent()) {
        // 授权仅属于本次详情读取。真正写入时再次检查，并只使用该响应的字段，不拼接展示缓存。
        confirm({
          deck: baseline,
          saveUpgrade: (updated) => {
            if (!isCurrent())
              return Promise.reject(new Error(i18next.t("Errors:ChangedDeck")));
            return this.saveRecord(deckId, updated, original);
          },
        });
      }
      return baseline;
    })()
      .catch((error) => {
        const current = this.state.decks.find((deck) => deck.deckId === deckId);
        if (session === this.session && current?.content) {
          this.state.error =
            error instanceof Error
              ? i18next.t("Errors:UpdateReason", { reason: error.message })
              : i18next.t("Errors:Update");
          if (!confirm) return current.content;
        }
        throw error;
      })
      .finally(() => {
        if (this.details.get(deckId)?.result === operation)
          this.details.delete(deckId);
      });
    this.details.set(deckId, { result: operation, forWrite: !!confirm });
    return operation;
  }

  save(deckId: string, deck: IDeck) {
    return this.saveRecord(deckId, deck);
  }

  private async hasLocalCopy(
    owner: DeckAccount,
    deck: IDeck,
    groups: Map<string, MdproDeck[]>,
    linkedIds: ReadonlySet<string>,
    current: () => boolean,
  ) {
    const version = deckVersion(deck);
    const candidate = (item?: MdproDeck) =>
      item?.userId === owner.id &&
      item.deckName === deck.deckName &&
      !item.isPublic &&
      !item.isDelete;
    const known = new Map(this.knownDecks);
    for (const item of this.state.decks) known.set(item.deckId, item);
    // A refresh can hide a copy without confirming deletion. Ask for its
    // detail even when only a previous preflight saw the ID.
    for (const [id, item] of known)
      if (candidate(item) && !groups.has(id)) groups.set(id, []);
    for (const [id, history] of this.copyHistory)
      if (history.names.has(deck.deckName) && !groups.has(id))
        groups.set(id, []);
    const summaries = new Map<string, MdproDeck | undefined>();
    let uncertain = false;
    for (const [id, group] of groups) {
      if (linkedIds.has(id) || this.isDeleted(id, owner.id)) continue;
      const prior = known.get(id);
      const history = this.copyHistory.get(id);
      if (!id?.trim()) {
        if (group.some(candidate)) uncertain = true;
        continue;
      }
      if (!candidate(prior) && !history?.names.has(deck.deckName)) continue;
      if (history?.disputed) {
        uncertain = true;
        continue;
      }
      if (!group.length) {
        // A newer tombstone can be seen only during preflight. Its detail
        // can disappear along with the ID on the next no-deletions list.
        const latest = history?.latest;
        if (
          latest &&
          (latest.isPublic || latest.isDelete) &&
          (!prior || !candidate(prior) || !conflictsWithCopy(prior, latest))
        )
          continue;
        summaries.set(id, history?.latest);
        continue;
      }
      // Newer public or deleted versions rule out a private copy. Their
      // card differences are immaterial, but stale evidence is insufficient.
      const latest = history?.latest;
      if (latest?.isPublic || latest?.isDelete) {
        const newer = group.some(
          (row) =>
            (row.isPublic || row.isDelete) &&
            !this.belowCopyRevision(row) &&
            (!prior || !candidate(prior) || !conflictsWithCopy(prior, row)),
        );
        const superseded = group.every(
          (row) =>
            row.isPublic ||
            row.isDelete ||
            (row.deckUpdateDate !== undefined &&
              latest.deckUpdateDate !== undefined &&
              row.deckUpdateDate < latest.deckUpdateDate),
        );
        if (!newer || !superseded) uncertain = true;
        continue;
      }
      // Compare all readable cards with one complete reference, even if
      // the first row was partial. Formatting alone is not a conflict.
      const parsed = group.map((row) => parseDeck(row, true));
      const index = parsed.findIndex(Boolean);
      const item = group[index] ?? group[0];
      if (
        group.some(
          (row) =>
            this.belowCopyRevision(row) ||
            (row !== item && conflictsWithCopy(item, row)),
        ) ||
        (prior && conflictsWithCopy(prior, item)) ||
        (history && conflictsWithCopy(history.latest, item))
      ) {
        uncertain = true;
        continue;
      }
      if (!candidate(item)) continue;
      if (parsed.some((content) => !content))
        summaries.set(id, history?.latest ?? item);
      else if (parsed[0] && deckVersion(parsed[0]) === version) return true;
    }
    // One verified copy suffices even if another detail is unavailable.
    for (const [id, item] of summaries) {
      if (!current()) throw new Error(i18next.t("Errors:Account"));
      const result = await this.dependencies
        .detail(owner, id)
        .catch(() => undefined);
      if (!current()) throw new Error(i18next.t("Errors:Account"));
      const data = result?.data;
      const prior = known.get(id);
      if (
        result?.code !== 0 ||
        !data ||
        data.userId !== owner.id ||
        data.deckId !== id
      ) {
        uncertain = true;
        continue;
      }
      this.observeCopy(data);
      if (
        this.belowCopyRevision(data) ||
        (item && conflictsWithCopy(item, data)) ||
        (prior && conflictsWithCopy(prior, data))
      ) {
        uncertain = true;
        continue;
      }
      if (!candidate(data)) continue;
      const content = parseDeck(data, true);
      if (!content) {
        uncertain = true;
        continue;
      }
      if (deckVersion(content) === version) return true;
    }
    if (uncertain) throw new Error(i18next.t("Errors:Unavailable"));
    return false;
  }

  async prepareLocalSync(
    deck: IDeck,
    link: CloudLink,
    current: () => boolean,
    fresh?: { linkedIds: ReadonlySet<string> },
  ) {
    const owner = this.account;
    const { deckId } = link;
    if (!owner || !current()) throw new Error(i18next.t("Errors:Account"));
    if (this.state.restoring) await this.ready;
    if (this.reading) await this.reading;
    if (owner !== this.account || !current())
      throw new Error(i18next.t("Errors:Account"));
    if (fresh) {
      // A different tab or device may have created this ID since the last
      // refresh. Check without invalidating the open editor's detail reads.
      const revision = this.revision;
      const result = await this.dependencies.list(owner);
      if (
        revision !== this.revision ||
        !current() ||
        result.code !== 0 ||
        !result.data
      )
        throw new Error(i18next.t("Errors:Unavailable"));
      const groups = this.observeList(owner, result.data);
      if (fresh.linkedIds.has(deckId) || this.observedIds.has(deckId))
        throw new Error(i18next.t("Errors:Unavailable"));
      const valid = () => revision === this.revision && current();
      const matched = await this.hasLocalCopy(
        owner,
        deck,
        groups,
        fresh.linkedIds,
        valid,
      );
      if (!valid()) throw new Error(i18next.t("Errors:ListUpdated"));
      if (matched) return "matched" as const;
    } else if (
      link.status === "reserved" ||
      !this.state.decks.some((item) => item.deckId === deckId)
    ) {
      // A lost acknowledgement can leave a reserved ID on the server.
      const list = this.refresh(owner);
      const revision = this.revision;
      await list;
      if (revision !== this.revision)
        throw new Error(i18next.t("Errors:ListUpdated"));
    }
    if (owner !== this.account || !current())
      throw new Error(i18next.t("Errors:Account"));
    if (this.isDeleted(deckId) || (fresh && this.knownDecks.has(deckId)))
      throw new Error(i18next.t("Errors:Unavailable"));
    const record = this.state.decks.find((item) => item.deckId === deckId);
    if (record) {
      if (fresh || record.isPublic)
        throw new Error(i18next.t("Errors:Unavailable"));
      const checked = await this.confirmForWrite(deckId);
      if (!checked || record.isPublic || !current())
        throw new Error(i18next.t("Errors:Unavailable"));
      return () => {
        if (!current())
          return Promise.reject(new Error(i18next.t("Errors:Account")));
        return checked.saveUpgrade(deck);
      };
    }
    if (link.status !== "reserved")
      throw new Error(i18next.t("Errors:Unavailable"));
    const revision = this.revision;
    return async (onCreate?: () => void) => {
      if (
        !current() ||
        owner !== this.account ||
        this.revision !== revision ||
        this.isDeleted(deckId)
      )
        throw new Error(i18next.t("Errors:ListUpdated"));
      await this.saveRecord(
        deckId,
        deck,
        {
          deckId,
          userId: owner.id,
          deckContributor: owner.username,
          deckName: deck.deckName,
          deckYdk: new YGOProDeck(deck).toYdkString(),
          deckCase: DEFAULT_DECK_CASE,
          deckProtector: 0,
          deckCoverCard1: 0,
          deckCoverCard2: 0,
          deckCoverCard3: 0,
          deckType: "",
          isPublic: false,
        },
        { onCreate },
      );
    };
  }

  private async saveRecord(
    deckId: string,
    deck: IDeck,
    original?: MdproDeck,
    creation?: { onCreate?: () => void },
  ) {
    const owner = this.account;
    if (!owner) throw new Error(i18next.t("Match:SignInFirst"));
    const key = `${owner.id}:${deckId}`;
    if (this.saving.has(key)) throw new Error(i18next.t("Errors:Saving"));
    if (this.deletions.has(key)) throw new Error(i18next.t("Errors:Deleting"));
    const record =
      original ?? this.state.decks.find((item) => item.deckId === deckId);
    if (!record) throw new Error(i18next.t("Errors:CloudUnavailable"));
    if (record.deckYdk === undefined)
      throw new Error(i18next.t("Errors:MissingData"));
    const session = this.session;
    const deckYdk = updateCloudDeckYdk(record.deckYdk, deck);
    const timestamp = Date.now();
    this.saving.add(key);
    try {
      creation?.onCreate?.();
      const response = await this.dependencies.save(owner, {
        ...record,
        // 自动换号保留详情中缺席的可选字段，避免发送清空分组的指令。
        deckType: original ? original.deckType : record.deckType ?? "",
        deckName: deck.deckName,
        deckYdk,
        deckUpdateDate: timestamp,
      });
      if (session !== this.session)
        throw new Error(i18next.t("Errors:VerifySave"));
      if (response.code !== 0 || response.data !== "true")
        throw new Error(response.message?.trim() || i18next.t("Errors:Save"));
      this.invalidateReads();
      const current = this.state.decks.find((item) => item.deckId === deckId);
      if (current)
        Object.assign(current, {
          deckName: deck.deckName,
          deckYdk,
          content: deck,
          needsRefresh: false,
          deckUpdateDate: timestamp,
          knownUpdateDate: Math.max(
            timestamp,
            current.knownUpdateDate ?? current.deckUpdateDate ?? timestamp,
          ),
          verifyAgainst: undefined,
        });
      else if (creation)
        this.state.decks.push({
          ...record,
          deckYdk,
          content: deck,
          needsRefresh: false,
          deckUpdateDate: timestamp,
          knownUpdateDate: timestamp,
        });
      await this.persist(owner.id);
    } finally {
      this.saving.delete(key);
    }
  }

  delete(deckId: string, expectedAccountId: number): Promise<void> {
    const owner = this.account;
    if (!owner || owner.id !== expectedAccountId)
      return Promise.reject(
        new Error(i18next.t("BuildDeck:AccountChangedBeforeDelete")),
      );
    const key = `${owner.id}:${deckId}`;
    if (this.saving.has(key))
      return Promise.reject(
        new Error(i18next.t("BuildDeck:WaitForSaveToDelete")),
      );
    const pending = this.deletions.get(key);
    if (pending) return pending;
    const operation = (async () => {
      const response = await this.dependencies.delete(owner, deckId);
      if (response.code !== 0 || response.data !== 1)
        throw new Error(response.message?.trim() || i18next.t("Errors:Delete"));
      this.deleted.add(key);
      if (this.account?.id === owner.id) {
        this.invalidateReads();
        this.state.decks = this.state.decks.filter(
          (deck) => deck.deckId !== deckId,
        );
      }
      await this.dependencies.cache
        .update(owner.id, (decks) =>
          decks.filter((deck) => deck.deckId !== deckId),
        )
        .catch(() => undefined);
    })().finally(() => this.deletions.delete(key));
    this.deletions.set(key, operation);
    return operation;
  }

  private invalidateReads() {
    ++this.revision;
    this.reading = undefined;
    this.state.loading = false;
  }

  private async persist(userId: number) {
    const decks: CloudDeckRecord[] = JSON.parse(
      JSON.stringify(this.state.decks),
    );
    await this.dependencies.cache
      .update(userId, () =>
        decks.filter((deck) => !this.isDeleted(deck.deckId, userId)),
      )
      .catch(() => undefined);
  }
}
