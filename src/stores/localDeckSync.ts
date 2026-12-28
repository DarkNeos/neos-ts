import { proxy } from "valtio";

import type { IDeck } from "./deckStore";
import type { DeckAccount } from "./onlineDecks";

export interface CloudLink {
  deckId: string;
  status: "reserved" | "synced" | "changed";
}

export interface LocalSyncDependencies {
  pending(userId: number): Promise<{ deck: IDeck; link?: CloudLink }[]>;
  changeLink(
    deck: IDeck,
    userId: number,
    expected: CloudLink | undefined,
    next: CloudLink,
  ): Promise<boolean>;
  acknowledge(deck: IDeck, userId: number, deckId: string): Promise<boolean>;
  generate(): Promise<string>;
  prepare(
    deck: IDeck,
    link: CloudLink,
    current: () => boolean,
    fresh: boolean,
  ): Promise<() => Promise<void>>;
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
            for (const { deck, link } of rows) {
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
                  !link,
                );
                if (
                  !current() ||
                  !(await this.dependencies.changeLink(deck, id, link, target))
                )
                  continue;
                if (!current()) return;
                await send();
                // Turning sync off stops new requests but cannot undo this acknowledged write.
                if (
                  !(await this.dependencies.acknowledge(
                    deck,
                    id,
                    target.deckId,
                  ))
                )
                  this.requested = true;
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
