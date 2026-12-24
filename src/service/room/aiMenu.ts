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
  if (separator <= 0 || title.length > titleLimit) return;
  const name = title.slice(0, separator);
  const deck = title.slice(separator + 3);
  if (!name.trim() || !deck.trim()) return;
  return { name, deck };
}

// The server looks up the first matching name OR deck. Never send a menu
// prefix or let the local snapshot supply an identifier absent from the menu.
export function resolveRoomAIs(
  titles: string[],
  catalog: readonly Bot[],
): RoomAI[] {
  const entries = [...new Set(titles)].map((title) => {
    const bot = splitTitle(title);
    if (!bot) throw new Error("Invalid AI menu title");
    return { ...bot, title };
  });
  return entries.map((entry) => {
    const { title, name, deck } = entry;
    const clipped = title.length === titleLimit;
    const matches = clipped
      ? catalog.filter((bot) => bot.name === name && bot.deck.startsWith(deck))
      : [];
    const unique = (id: string) =>
      /^[\p{L}\p{N} ·・._'-]+$/u.test(id) &&
      id.trim() === id &&
      !entries.some(
        (other) =>
          other !== entry &&
          (other.name === id ||
            other.deck === id ||
            (other.title.length === titleLimit && id.startsWith(other.deck))),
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
export class AIMenu {
  private slots: string[] = [];
  private titles = new Set<string>();

  private readonly size: 2 | 4;

  constructor(size: 2 | 4) {
    this.size = size;
  }

  enter(pos: number, name: string): "next" | string[] | undefined {
    if (pos !== this.slots.length) throw new Error("Unordered AI menu");
    this.slots.push(name);
    if (this.slots.length < this.size) return;

    const page = this.slots;
    this.slots = [];
    const first = this.titles.size === 0;
    const prev = page[0] === "上一页" || page[0] === "Previous Page";
    const next = page[3] === "下一页" || page[3] === "Next Page";
    if (prev === first) throw new Error("Unexpected AI menu navigation");
    if (prev) page.shift();
    if (next) page.pop();
    if (first && !next && page.at(-1) === "") page.pop();
    const count = this.titles.size;
    for (const title of page) {
      if (!splitTitle(title)) throw new Error("Not an AI menu");
      this.titles.add(title);
    }
    if (this.titles.size === count) throw new Error("Repeated AI menu page");
    return next ? "next" : [...this.titles];
  }
}
