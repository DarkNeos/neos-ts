import { proxy } from "valtio";

import type { IDeck } from "./deckStore";
import type { DeckAccount } from "./onlineDecks";

export const deckVersion = ({ deckName, main, extra, side }: IDeck) =>
  JSON.stringify([deckName, main, extra, side]);

export interface CloudLink {
  deckId: string;
  status: "reserved" | "synced" | "changed";
  // Once adopted by a retry, the initial creator may no longer release this ID.
  adopted?: true;
  // Each local edit and stale completion invalidates earlier acknowledgements.
  revision?: number;
}

export type SyncOutcome = "unsent" | "uncertain" | "synced";

export interface LocalSyncDependencies {
  pending(
    userId: number,
  ): Promise<
    { deck: IDeck; link?: CloudLink; linkedIds: ReadonlySet<string> }[]
  >;
  changeLink(
    deck: IDeck,
    userId: number,
    expected: CloudLink | undefined,
    next: CloudLink | "matched",
  ): Promise<boolean>;
  finish(
    deck: IDeck,
    userId: number,
    deckId: string,
    outcome: SyncOutcome,
    revision?: number,
  ): Promise<boolean>;
  notifyPeers(): void;
  generate(): Promise<string>;
  prepare(
    deck: IDeck,
    link: CloudLink,
    current: () => boolean,
    fresh?: { linkedIds: ReadonlySet<string> },
  ): Promise<((onCreate: () => void) => Promise<void>) | "matched">;
  account(): DeckAccount | undefined;
  exclusive(run: () => Promise<void>): Promise<void>;
}

/** Only committed rows enter this queue. A failed pass waits for the next trigger. */
export class LocalDeckSync {
  readonly state = proxy({ enabled: true, failed: false });
  private session = 0;
  private requested = false;
  private running?: Promise<void>;
  private dependencies: LocalSyncDependencies;

  constructor(dependencies: LocalSyncDependencies) {
    this.dependencies = dependencies;
  }

  reset(enabled = this.state.enabled) {
    ++this.session;
    this.state.enabled = enabled;
    this.state.failed = false;
    return this.request();
  }

  request() {
    this.requested = true;
    return (this.running ??= this.drain());
  }

  private async drain() {
    // Start after request() installs the shared promise, including for guests.
    await Promise.resolve();
    try {
      while (this.requested) {
        this.requested = false;
        const account = this.dependencies.account();
        if (
          !this.state.enabled ||
          !account?.token ||
          !Number.isSafeInteger(account.id)
        )
          continue;
        const { id, token } = account;
        const session = this.session;
        const current = () => {
          const user = this.dependencies.account();
          return (
            session === this.session && user?.id === id && user.token === token
          );
        };
        let failed = false;
        try {
          await this.dependencies.exclusive(async () => {
            if (!current()) return;
            const rows = await this.dependencies.pending(id);
            for (const { deck, link, linkedIds } of rows) {
              if (!current()) return;
              try {
                const target: CloudLink = link ?? {
                  deckId: await this.dependencies.generate(),
                  status: "reserved",
                };
                if (!current()) return;
                // Resolve ownership, collisions and detail before reserving an ID.
                // The transaction then rechecks the local version immediately before sending.
                const send = await this.dependencies.prepare(
                  deck,
                  target,
                  current,
                  link ? undefined : { linkedIds },
                );
                if (!current()) return;
                if (send === "matched") {
                  await this.dependencies.changeLink(
                    deck,
                    id,
                    undefined,
                    "matched",
                  );
                  continue;
                }
                if (
                  !(await this.dependencies.changeLink(deck, id, link, target))
                ) {
                  // The previous session may have released this unsent ID
                  // during preparation. Re-read the row before retrying.
                  if (link?.status === "reserved") this.requested = true;
                  continue;
                }
                // A new reservation only becomes retryable once creation starts.
                // A previous attempt may already be on the server.
                let outcome: SyncOutcome = link ? "uncertain" : "unsent";
                try {
                  if (!current()) return;
                  await send(() => {
                    outcome = "uncertain";
                  });
                  outcome = "synced";
                } finally {
                  // Even a lost response can supersede another tab's newer write.
                  if (
                    !(await this.dependencies.finish(
                      deck,
                      id,
                      target.deckId,
                      outcome,
                      target.revision,
                    ))
                  ) {
                    this.requested = true;
                    this.dependencies.notifyPeers();
                  }
                }
              } catch {
                failed = true;
              }
            }
          });
        } catch {
          failed = true;
        }
        if (current()) this.state.failed = failed;
      }
    } finally {
      this.running = undefined;
    }
  }
}
