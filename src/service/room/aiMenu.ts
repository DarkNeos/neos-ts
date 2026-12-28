// SRVPro2 reserves these exact codes for menus or random matchmaking.
const reserved = new Set([
  "",
  "B",
  "L",
  "S",
  "M",
  "T",
  "TOR",
  "TR",
  "OOR",
  "OR",
  "TOMR",
  "TMR",
  "OOMR",
  "OMR",
  "CR",
  "CMR",
]);

export function isCustomAIRoom(password: string) {
  const code = password.trim().toUpperCase();
  return !reserved.has(code) && !code.startsWith("AI");
}

interface Bot {
  name: string;
  deck: string;
}

export interface RoomAI extends Bot {
  title: string;
  identifier?: string;
}

const titleLimit = 20;

function splitTitle(title: string) {
  const separator = title.indexOf(" - ");
  if (separator === -1 && title.length === titleLimit) {
    const name = title.replace(/ -?$/, "");
    if (name.trim()) return { name, deck: "" };
  }
  if (separator <= 0 || title.length > titleLimit) return;
  const name = title.slice(0, separator);
  const deck = title.slice(separator + 3);
  if (!name.trim() || (!deck.trim() && title.length < titleLimit)) return;
  return { name, deck };
}

// Even a separator inside the name may precede a partially visible real
// separator. When the entire deck is missing it could match any later ID.
function couldHideEntireDeck(title: string) {
  return (
    title.length === titleLimit &&
    (!title.includes(" - ") || title.endsWith(" ") || title.endsWith(" -"))
  );
}

// The first match wins. An earlier truncated row can hide a matching deck
// after any separator, even if no characters of that deck fit on screen.
function couldMaskDeck(title: string, id: string) {
  if (title.length !== titleLimit) return false;
  if (couldHideEntireDeck(title)) return true;
  for (
    let i = title.indexOf(" - ");
    i !== -1;
    i = title.indexOf(" - ", i + 1)
  ) {
    if (id.startsWith(title.slice(i + 3))) return true;
  }
  return false;
}

// A single page has up to four titles. In a paged menu the fourth slot
// on the first page is always navigation, even when reading cached rows.
function hasFirstPageSeparator(titles: string[]) {
  const first = titles.length > 4 ? titles.slice(0, 3) : titles;
  return first.some((title) => title.includes(" - "));
}

// The server looks up the first matching name OR deck. Never send a menu
// prefix or let the local snapshot supply an identifier absent from the menu.
export function resolveRoomAIs(
  titles: string[],
  catalog: readonly Bot[],
): RoomAI[] {
  if (!hasFirstPageSeparator(titles)) throw new Error("Not an AI menu");
  const counts = new Map<string, number>();
  for (const title of titles) counts.set(title, (counts.get(title) ?? 0) + 1);
  const entries = [...counts.keys()].map((title) => {
    const bot = splitTitle(title);
    if (!bot) throw new Error("Invalid AI menu title");
    return { ...bot, title };
  });
  return entries.map((entry, index) => {
    const { title, name, deck } = entry;
    const clipped = title.length === titleLimit;
    // A repeated 20-unit title can hide two different decks. Even at a
    // page boundary we cannot tell that collision from a repeated last row.
    if (
      !deck.trim() ||
      couldHideEntireDeck(title) ||
      (clipped && counts.get(title)! > 1) ||
      title.indexOf(" - ") !== title.lastIndexOf(" - ")
    ) {
      return { ...entry, deck: clipped ? deck + "…" : deck };
    }
    const matches = clipped
      ? catalog.filter((bot) => bot.name === name && bot.deck.startsWith(deck))
      : [];
    const unique = (id: string) =>
      /^[\p{L}\p{N} ·・._'-]+$/u.test(id) &&
      id.trim() === id &&
      !entries.some(
        (other, position) =>
          other !== entry &&
          (other.title.startsWith(id + " - ") ||
            other.title.endsWith(" - " + id) ||
            (position < index && couldMaskDeck(other.title, id))),
      );
    return {
      title,
      name,
      deck: !clipped
        ? deck
        : matches.length === 1
        ? matches[0].deck
        : deck + "…",
      identifier: unique(name)
        ? name
        : !clipped && unique(deck)
        ? deck
        : undefined,
    };
  });
}

// A next-page action is a KICK on the wire. Only the exact virtual roster
// layout is navigable. SRVPro2 pads short single-page menus with empty slots.
export class RoomMenu {
  private slots: string[] = [];
  private titles: string[] = [];
  private readonly seenPages = new Set<string>();
  private roomPages = 0;

  private readonly size: 2 | 4;

  private readonly kind: "L" | "B";

  constructor(size: 2 | 4, kind: "L" | "B") {
    this.kind = kind;
    this.size = size;
  }

  enter(pos: number, name: string): "next" | string[] | undefined {
    if (pos !== this.slots.length) throw new Error("Unordered room menu");
    this.slots.push(name);
    if (this.slots.length < this.size) return;

    const page = this.slots;
    this.slots = [];
    const first = this.titles.length === 0;
    const prev = page[0] === "上一页" || page[0] === "Previous Page";
    const next = page[3] === "下一页" || page[3] === "Next Page";
    if (prev === first) throw new Error("Unexpected room menu navigation");
    // Different full room codes can produce entire identical clipped pages.
    // Bound L by page count and the transport deadline, not by title identity.
    if (this.kind === "L") {
      if (++this.roomPages > 128) throw new Error("Room list too long");
    } else {
      const signature = JSON.stringify(page);
      if (this.seenPages.has(signature))
        throw new Error("Repeated room menu page");
      this.seenPages.add(signature);
    }
    if (prev) page.shift();
    if (next) page.pop();
    if (first && !next && page.at(-1) === "") page.pop();
    // Long player names alone are insufficient evidence to start paging.
    if (this.kind === "L") {
      if (
        !page.every(
          (title) => !title || /^(W|S|G[0-9]+([SRF]|T[0-9]+))\|/.test(title),
        )
      )
        throw new Error("Invalid room list");
    } else if (
      !page.every(splitTitle) ||
      (first && !hasFirstPageSeparator(page))
    )
      throw new Error("Not an AI menu");
    this.titles.push(...page);
    return next ? "next" : this.titles;
  }
}

export class AIMenu extends RoomMenu {
  constructor(size: 2 | 4) {
    super(size, "B");
  }
}
