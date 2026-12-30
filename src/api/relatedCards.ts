import { isExtraDeckCard, isMonster, isToken, ruleName } from "@/common";

import type { CardMeta } from "./cards";

export type Relation = "NamedCards" | "SeriesCards" | "ConditionCards";

export interface RelatedResult {
  cards: CardMeta[];
  reasons: Map<number, Relation>;
}

interface Condition {
  race: number;
  level: number;
  comparison?: string;
}

// Require the Level and race to modify the same monster. A distant clause
// may describe a different monster, a cost, or a restriction on the player.
const patterns = [
  /(\d+)星(以下|以上)?的?([^\s「」的族]{1,8})族怪兽/gu,
  /レベル(\d+)(以下|以上)?の?([^\s「」の族]{1,10})族モンスター/gu,
  /\bLevel (\d+)(?: or (lower|higher))? ([\w -]{1,24}?)(?:-Type)? monsters?\b/gi,
];

function conditions(text: string, races: ReadonlyMap<string, number>) {
  const result: Condition[] = [];
  const normalized = text.normalize("NFKC");
  for (const pattern of patterns) {
    for (const [, level, comparison, name] of normalized.matchAll(pattern)) {
      const race = races.get(name.toLowerCase());
      if (race)
        result.push({
          race,
          level: Number(level),
          comparison: comparison?.toLowerCase(),
        });
    }
  }
  return result;
}

function matches({ race, level, comparison }: Condition, { data }: CardMeta) {
  const type = data.type ?? 0;
  if (
    data.race !== race ||
    !isMonster(type) ||
    isExtraDeckCard(type) ||
    !data.level
  )
    return false;
  if (comparison === "以下" || comparison === "lower")
    return data.level <= level;
  if (comparison === "以上" || comparison === "higher")
    return data.level >= level;
  return data.level === level;
}

function seriesCodes(card: CardMeta) {
  const codes = new Set<number>();
  const exact = card.data.setcodeExact ?? card.data.setcode ?? 0;
  for (let packed = BigInt.asUintN(64, BigInt(exact)); packed; packed >>= 16n) {
    const code = Number(packed & 0xffffn);
    if (code) codes.add(code);
  }
  return codes;
}

function append<K, V>(index: Map<K, V[]>, key: K, value: V) {
  const list = index.get(key);
  if (list) list.push(value);
  else index.set(key, [value]);
}

/** Build once per pool. Keep reverse lookups, without expanding every pair. */
export function indexRelatedCards(
  pool: readonly CardMeta[],
  setNames: ReadonlyMap<number, string>,
  raceNames: ReadonlyMap<number, string>,
) {
  const races = new Map<string, number>();
  for (const [race, label] of raceNames)
    races.set(label.normalize("NFKC").replace(/族$/, "").toLowerCase(), race);
  const sets = new Map<string, number[]>();
  for (const [code, labels] of setNames) {
    const name = labels.split("\t")[0].trim();
    if (!name) continue;
    append(sets, name, code);
    // Keep literal slashes in /Assault Mode and D/D. Also accept the
    // individual names of compounds such as Polymerization/Fusion.
    const parts = name.split(/[/／]/).map((part) => part.trim());
    if (parts.length > 1 && parts.every((part) => part.length > 1))
      for (const part of parts) append(sets, part, code);
  }

  const byId = new Map<number, CardMeta>();
  for (const card of pool)
    if (!isToken(card.data.type ?? 0) && !byId.has(card.id))
      byId.set(card.id, card);

  // An environment can admit several printings without their original ID.
  const printings = new Map<number, CardMeta>();
  const artworkNames = new Map<CardMeta, string[]>();
  const names = new Map<string, CardMeta[]>();
  const mentions = new Map<string, CardMeta[]>();
  const members = new Map<number, CardMeta[]>();
  const support = new Map<number, CardMeta[]>();
  const references = new Map<CardMeta, Set<string>>();
  const families = new Map<CardMeta, Set<number>>();
  const byRace = new Map<number, CardMeta[]>();
  const filters = new Map<CardMeta, Condition[]>();
  const providers = new Map<
    number,
    { card: CardMeta; condition: Condition }[]
  >();

  for (const [id, card] of byId) {
    const { alias, race } = card.data;
    const { name, desc } = card.text;
    if (alias && !ruleName(id, alias)) {
      const base = byId.get(alias) ?? printings.get(alias);
      if (base) {
        byId.set(id, base);
        // Artwork identity is independent of the translation on a printing.
        if (name && name !== base.text.name) {
          append(names, name, base);
          append(artworkNames, base, name);
        }
        continue;
      }
      printings.set(alias, card);
    }
    if (name) append(names, name, card);
    const codes = seriesCodes(card);
    const family = new Set(codes);
    for (const code of codes) {
      // A subseries also satisfies each parent mask (see ifSetCard).
      for (let mask = 0; mask <= 0xf000; mask += 0x1000)
        if ((code & mask) === mask) family.add((code & 0xfff) | mask);
    }
    if (family.size) families.set(card, family);
    for (const code of family) append(members, code, card);

    const quoted = new Set<string>();
    for (const match of (desc ?? "").matchAll(
      /「([^」]+)」|『([^』]+)』|“([^”]+)”|"([^"]+)"/gu,
    ))
      quoted.add(match[1] ?? match[2] ?? match[3] ?? match[4]);
    if (quoted.size) references.set(card, quoted);
    for (const label of quoted) {
      append(mentions, label, card);
      for (const code of sets.get(label) ?? []) append(support, code, card);
    }
    if (race) append(byRace, race, card);
    const rules = conditions(desc ?? "", races);
    if (rules.length) filters.set(card, rules);
    for (const condition of rules)
      append(providers, condition.race, { card, condition });
  }

  return (id: number): RelatedResult => {
    const reasons = new Map<number, Relation>();
    const cards: CardMeta[] = [];
    const source = byId.get(id);
    const collect = (items: CardMeta[] | undefined, reason: Relation) => {
      for (const item of items ?? []) {
        if (item === source || reasons.has(item.id)) continue;
        cards.push(item);
        reasons.set(item.id, reason);
      }
    };
    if (source) {
      const quoted = references.get(source) ?? [];
      for (const label of quoted) collect(names.get(label), "NamedCards");
      collect(mentions.get(source.text.name ?? ""), "NamedCards");
      for (const name of artworkNames.get(source) ?? [])
        collect(mentions.get(name), "NamedCards");

      for (const label of quoted)
        for (const code of sets.get(label) ?? [])
          collect(members.get(code), "SeriesCards");
      for (const code of families.get(source) ?? [])
        collect(support.get(code), "SeriesCards");
      for (const code of families.get(source) ?? [])
        collect(members.get(code), "SeriesCards");

      for (const rule of filters.get(source) ?? [])
        collect(
          byRace.get(rule.race)?.filter((card) => matches(rule, card)),
          "ConditionCards",
        );
      for (const { card, condition } of providers.get(source.data.race ?? 0) ??
        [])
        if (matches(condition, source)) collect([card], "ConditionCards");
    }
    return { cards, reasons };
  };
}
