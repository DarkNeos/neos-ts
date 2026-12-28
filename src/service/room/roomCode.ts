// Short room-name codes accepted by the SRVPro2 servers used for direct
// custom rooms. The server parses comma-separated tokens
// before the last '#', in its own fixed order, so the builder never emits two
// choices for the same field.

export const ROOM_CODE_MAX_LENGTH = 20;
export const ROOM_CODE_MIN_TIME_SECONDS = 60;
export const ROOM_CODE_MAX_TIME_SECONDS = 999;

export type RoomCodeMode = "single" | "match" | "tag";
export type RoomCodeCardPool =
  | "default"
  | "ocgOnly"
  | "tcgOnly"
  | "ocgTcg"
  | "simplifiedChinese"
  | "custom"
  | "noUnique";
export type RoomCodeTimeUnit = "minutes" | "seconds";

export interface RoomCodeOptions {
  mode: RoomCodeMode;
  cardPool: RoomCodeCardPool;
  /** Empty means the server default. */
  startLp: string;
  /** Server code value: 0 unlimited, 1–60 minutes, 61–999 seconds. */
  timeLimit: string;
  timeUnit: RoomCodeTimeUnit;
  startHand: string;
  drawCount: string;
  /** "default", "none" or a 1-based server banlist number. */
  banlist: string;
  /** "default" or a duel rule 1–5. */
  duelRule: string;
  noCheckDeck: boolean;
  noShuffleDeck: boolean;
}

export const initialRoomCodeOptions: RoomCodeOptions = {
  mode: "single",
  cardPool: "default",
  startLp: "",
  timeLimit: "",
  timeUnit: "minutes",
  startHand: "",
  drawCount: "",
  banlist: "default",
  duelRule: "default",
  noCheckDeck: false,
  noShuffleDeck: false,
};

export const roomCodeCardPoolTokens: Readonly<
  Record<Exclude<RoomCodeCardPool, "default">, string>
> = {
  ocgOnly: "OO",
  tcgOnly: "TO",
  ocgTcg: "OT",
  simplifiedChinese: "SC",
  custom: "DIY",
  noUnique: "NU",
};

export interface RoomCodeIssue {
  field:
    | "startLp"
    | "timeLimit"
    | "startHand"
    | "drawCount"
    | "banlist"
    | "duelRule"
    | "roomName"
    | "password";
  kind: "range" | "integer" | "tooLong" | "hash";
  min?: number;
  max?: number;
  length?: number;
}

export interface RoomCodeBuild {
  password: string;
  issues: RoomCodeIssue[];
}

const numberOrNull = (value: string): number | null | undefined => {
  const text = value.trim();
  if (!text) return null;
  const number = Number(text);
  if (!Number.isFinite(number)) return undefined;
  return number;
};

const integerInRange = (value: string, min: number, max: number) => {
  const number = numberOrNull(value);
  return (
    number !== null &&
    number !== undefined &&
    Number.isInteger(number) &&
    number >= min &&
    number <= max
  );
};

/** The seconds the server will actually store for the current time fields. */
export function roomCodeTimeSeconds(options: RoomCodeOptions): number | null {
  const number = numberOrNull(options.timeLimit);
  if (number === null || number === undefined) return null;
  if (number === 0) return 0;
  if (options.timeUnit === "minutes") return Math.min(number * 60, 999);
  return number;
}

export function roomCodeTimeToken(options: RoomCodeOptions): string | null {
  const number = numberOrNull(options.timeLimit);
  if (number === null || number === undefined) return null;
  if (options.timeUnit === "seconds" && number === 60) return "TM1";
  return `TM${number}`;
}

export function validateRoomCodeOptions(
  options: RoomCodeOptions,
  banlistCount: number,
): RoomCodeIssue[] {
  const issues: RoomCodeIssue[] = [];
  const check = (
    field: RoomCodeIssue["field"],
    value: string,
    min: number,
    max: number,
  ) => {
    if (!value.trim()) return;
    const number = numberOrNull(value);
    if (number === undefined || number === null || !Number.isInteger(number))
      issues.push({ field, kind: "integer" });
    else if (number < min || number > max)
      issues.push({ field, kind: "range", min, max });
  };
  check("startLp", options.startLp, 1, 99999);
  check("startHand", options.startHand, 1, 40);
  check("drawCount", options.drawCount, 0, 35);
  if (options.timeLimit.trim()) {
    const number = numberOrNull(options.timeLimit);
    if (number === undefined || number === null || !Number.isInteger(number))
      issues.push({ field: "timeLimit", kind: "integer" });
    else if (
      number !== 0 &&
      !(options.timeUnit === "minutes"
        ? number >= 1 && number <= 60
        : number >= 60 && number <= 999)
    )
      issues.push({
        field: "timeLimit",
        kind: "range",
        min: options.timeUnit === "minutes" ? 1 : 60,
        max: options.timeUnit === "minutes" ? 60 : 999,
      });
  }
  if (
    options.banlist !== "default" &&
    options.banlist !== "none" &&
    !integerInRange(options.banlist, 1, banlistCount)
  )
    issues.push({
      field: "banlist",
      kind: "range",
      min: 1,
      max: banlistCount,
    });
  if (options.duelRule !== "default" && !integerInRange(options.duelRule, 1, 5))
    issues.push({ field: "duelRule", kind: "range", min: 1, max: 5 });
  return issues;
}

export function roomCodeTokens(options: RoomCodeOptions): string[] {
  const tokens: string[] = [];
  if (options.mode === "match") tokens.push("M");
  if (options.mode === "tag") tokens.push("T");
  if (options.cardPool !== "default")
    tokens.push(roomCodeCardPoolTokens[options.cardPool]);
  if (integerInRange(options.startLp, 1, 99999))
    tokens.push(`LP${Number(options.startLp.trim())}`);
  const timeToken = roomCodeTimeToken(options);
  if (timeToken && integerInRange(options.timeLimit, 0, 999))
    tokens.push(timeToken);
  if (integerInRange(options.startHand, 1, 40))
    tokens.push(`ST${Number(options.startHand.trim())}`);
  if (integerInRange(options.drawCount, 0, 35))
    tokens.push(`DR${Number(options.drawCount.trim())}`);
  if (options.banlist === "none") tokens.push("NF");
  else if (
    options.banlist !== "default" &&
    integerInRange(options.banlist, 1, 999)
  )
    tokens.push(`LF${Number(options.banlist.trim())}`);
  if (options.duelRule !== "default" && integerInRange(options.duelRule, 1, 5))
    tokens.push(`MR${Number(options.duelRule.trim())}`);
  if (options.noCheckDeck) tokens.push("NC");
  if (options.noShuffleDeck) tokens.push("NS");
  return tokens;
}

export function buildRoomCode(
  options: RoomCodeOptions,
  roomName: string,
  fallbackName: string,
  banlistCount: number,
  classic = false,
): RoomCodeBuild {
  // The modern list catalogue and format overrides do not belong to classic rooms.
  if (classic) {
    options = {
      ...options,
      cardPool: "default",
      banlist: "default",
      duelRule: "default",
    };
  }
  const issues = validateRoomCodeOptions(options, banlistCount);
  const name = roomName.trim();
  if (name.includes("#")) issues.push({ field: "roomName", kind: "hash" });
  const tokens = roomCodeTokens(options);
  const prefix = tokens.length ? `${tokens.join(",")}#` : "";
  const available = ROOM_CODE_MAX_LENGTH - prefix.length;
  // An auto-generated name yields to the option codes: use as much of the
  // fallback as the 20-unit limit leaves. A name the player typed is never
  // shortened. When the codes leave no room for a character, keeping the
  // full fallback lets the usual length issue block the submission.
  const generatedName =
    available > 0 ? fallbackName.slice(0, available) : fallbackName;
  const effectiveName = name || generatedName;
  const password = `${prefix}${effectiveName}`;
  if (password.length > ROOM_CODE_MAX_LENGTH)
    issues.push({
      field: "password",
      kind: "tooLong",
      length: password.length,
    });
  return { password, issues };
}

export function createRoomCodeFallbackName(): string {
  return `Neos-${Math.random().toString(36).slice(2, 6)}`;
}

export const classicServers = ["408", "1103"] as const;

export function isClassicServer(
  name: unknown,
): name is (typeof classicServers)[number] {
  return classicServers.some((server) => server === name);
}

export function supportsRoomCode(name: string | undefined): boolean {
  return name === "koishi" || name === "pre-release" || isClassicServer(name);
}
