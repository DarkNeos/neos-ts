import { useTranslation } from "react-i18next";
import { useSnapshot } from "valtio";

import { forbidden } from "@/api";
import {
  ROOM_CODE_MAX_LENGTH,
  type RoomCodeCardPool,
  type RoomCodeIssue,
  type RoomCodeMode,
  type RoomCodeOptions,
  roomCodeTimeSeconds,
  type RoomCodeTimeUnit,
} from "@/service/room/roomCode";
import { initStore } from "@/stores";
import { Checkbox, Input, Select } from "@/ui/controls";

import styles from "./AdvancedRoomOptions.module.scss";
import classicStyles from "./classic/index.module.scss";

interface Props {
  classic: boolean;
  value: RoomCodeOptions;
  roomName: string;
  password: string;
  issues: RoomCodeIssue[];
  onChange: (value: RoomCodeOptions) => void;
  onRoomNameChange: (value: string) => void;
}

const cardPoolValues: RoomCodeCardPool[] = [
  "default",
  "ocgOnly",
  "tcgOnly",
  "ocgTcg",
  "simplifiedChinese",
  "custom",
  "noUnique",
];

export function AdvancedRoomOptions({
  classic,
  value,
  roomName,
  password,
  issues,
  onChange,
  onRoomNameChange,
}: Props) {
  const { t } = useTranslation("MatchModal");
  const { t: tRoom } = useTranslation("CustomRoomContent");
  const { forbidden: banlistsLoaded } = useSnapshot(initStore);
  const banlistOptions = [
    { value: "default", label: t("ServerDefault") },
    { value: "none", label: t("NoBanlist") },
    ...(banlistsLoaded
      ? forbidden.items.map((item, index) => ({
          value: String(index + 1),
          label: `${index + 1} · ${item.name}`,
        }))
      : []),
  ];
  const modeOptions = [
    { value: "single", label: tRoom("SingleMatchMode") },
    { value: "match", label: tRoom("TournamentMode") },
    { value: "tag", label: tRoom("TagMode") },
  ];
  const cardPoolOptions = cardPoolValues.map((pool) => ({
    value: pool,
    label: {
      default: t("ServerDefault"),
      ocgOnly: t("OcgOnly"),
      tcgOnly: t("TcgOnly"),
      ocgTcg: t("OcgTcg"),
      simplifiedChinese: tRoom("SimplifiedChinese"),
      custom: tRoom("CustomCards"),
      noUnique: tRoom("ExclusiveCardsProhibited"),
    }[pool],
  }));
  const duelRuleOptions = [
    { value: "default", label: t("ServerDefault") },
    ...[1, 2, 3, 4, 5].map((rule) => ({
      value: String(rule),
      label: tRoom(
        [
          "MasterRule1",
          "MasterRule2",
          "MasterRule3",
          "NewMasterRule",
          "MasterRule2020",
        ][rule - 1],
      ),
    })),
  ];
  const timeUnitOptions: { value: RoomCodeTimeUnit; label: string }[] = [
    { value: "minutes", label: t("TimeUnitMinutes") },
    { value: "seconds", label: t("TimeUnitSeconds") },
  ];
  const timeSeconds = roomCodeTimeSeconds(value);
  const hasIssue = (field: RoomCodeIssue["field"]) =>
    issues.some((issue) => issue.field === field);
  const labelForField = (field: RoomCodeIssue["field"]) =>
    ({
      startLp: tRoom("Initial"),
      timeLimit: t("TimeLimit"),
      startHand: tRoom("InitialHandSize"),
      drawCount: tRoom("DrawPerTurn"),
      banlist: t("Banlist"),
      duelRule: tRoom("DuelRules"),
      roomName: t("RoomName"),
      password: t("FinalRoomPassword"),
    })[field];
  const describeIssue = (issue: RoomCodeIssue) => {
    if (issue.kind === "integer")
      return t("IssueInteger", { label: labelForField(issue.field) });
    if (issue.kind === "range")
      return t("IssueRange", {
        label: labelForField(issue.field),
        min: issue.min,
        max: issue.max,
      });
    if (issue.kind === "hash") return t("IssueHash");
    return t("IssueTooLong", {
      length: issue.length ?? password.length,
      max: ROOM_CODE_MAX_LENGTH,
    });
  };
  const tooLong = issues.some(
    (issue) => issue.field === "password" && issue.kind === "tooLong",
  );
  const update = (patch: Partial<RoomCodeOptions>) =>
    onChange({ ...value, ...patch });
  return (
    <section
      id="match-advanced-panel"
      className={styles.panel}
      aria-label={t("AdvancedOptions")}
      data-testid="match-advanced-panel"
    >
      <div className={styles.grid}>
        <label className={styles.field} htmlFor="match-advanced-room-name">
          {t("RoomName")}
          <Input
            id="match-advanced-room-name"
            data-testid="match-advanced-room-name"
            value={roomName}
            maxLength={ROOM_CODE_MAX_LENGTH}
            placeholder={t("RoomNamePlaceholder")}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-invalid={hasIssue("roomName") || tooLong || undefined}
            onChange={(event) => onRoomNameChange(event.target.value)}
          />
        </label>
        <label className={styles.field} htmlFor="match-advanced-mode">
          {tRoom("DuelMode")}
          <Select<RoomCodeMode>
            id="match-advanced-mode"
            popupClassName={classic ? classicStyles.menu : undefined}
            data-testid="match-advanced-mode"
            aria-label={tRoom("DuelMode")}
            value={value.mode}
            options={modeOptions}
            onChange={(mode) => update({ mode })}
          />
        </label>
        {!classic && (
          <label className={styles.field} htmlFor="match-advanced-card-pool">
            {tRoom("CardsAllowed")}
            <Select<RoomCodeCardPool>
              id="match-advanced-card-pool"
              data-testid="match-advanced-card-pool"
              aria-label={tRoom("CardsAllowed")}
              value={value.cardPool}
              options={cardPoolOptions}
              onChange={(cardPool) => update({ cardPool })}
            />
          </label>
        )}
        <label className={styles.field} htmlFor="match-advanced-start-lp">
          {tRoom("Initial")}
          <Input
            id="match-advanced-start-lp"
            data-testid="match-advanced-start-lp"
            type="number"
            min={1}
            max={99999}
            step={1}
            inputMode="numeric"
            value={value.startLp}
            placeholder={t("ServerDefault")}
            aria-invalid={hasIssue("startLp") || undefined}
            onChange={(event) => update({ startLp: event.target.value })}
          />
        </label>
        <div className={styles.field}>
          <label htmlFor="match-advanced-time-limit">{t("TimeLimit")}</label>
          <div className={styles.timeRow}>
            <Input
              id="match-advanced-time-limit"
              data-testid="match-advanced-time-limit"
              type="number"
              min={0}
              max={value.timeUnit === "minutes" ? 60 : 999}
              step={1}
              inputMode="numeric"
              value={value.timeLimit}
              placeholder={t("ServerDefault")}
              aria-invalid={hasIssue("timeLimit") || undefined}
              onChange={(event) => update({ timeLimit: event.target.value })}
            />
            <Select<RoomCodeTimeUnit>
              id="match-advanced-time-unit"
              popupClassName={classic ? classicStyles.menu : undefined}
              data-testid="match-advanced-time-unit"
              aria-label={t("TimeUnit")}
              value={value.timeUnit}
              options={timeUnitOptions}
              onChange={(timeUnit) => update({ timeUnit })}
            />
          </div>
          <small className={styles.rangeHint}>
            {value.timeUnit === "minutes"
              ? t("TimeLimitMinutesHint")
              : t("TimeLimitSecondsHint")}
            {timeSeconds !== null &&
              ` · ${t("EffectiveSeconds", { seconds: timeSeconds })}`}
          </small>
        </div>
        <label className={styles.field} htmlFor="match-advanced-start-hand">
          {tRoom("InitialHandSize")}
          <Input
            id="match-advanced-start-hand"
            data-testid="match-advanced-start-hand"
            type="number"
            min={1}
            max={40}
            step={1}
            inputMode="numeric"
            value={value.startHand}
            placeholder={t("ServerDefault")}
            aria-invalid={hasIssue("startHand") || undefined}
            onChange={(event) => update({ startHand: event.target.value })}
          />
        </label>
        <label className={styles.field} htmlFor="match-advanced-draw-count">
          {tRoom("DrawPerTurn")}
          <Input
            id="match-advanced-draw-count"
            data-testid="match-advanced-draw-count"
            type="number"
            min={0}
            max={35}
            step={1}
            inputMode="numeric"
            value={value.drawCount}
            placeholder={t("ServerDefault")}
            aria-invalid={hasIssue("drawCount") || undefined}
            onChange={(event) => update({ drawCount: event.target.value })}
          />
        </label>
        {!classic && (
          <>
            <label className={styles.field} htmlFor="match-advanced-banlist">
              {t("Banlist")}
              <Select<string>
                id="match-advanced-banlist"
                data-testid="match-advanced-banlist"
                aria-label={t("Banlist")}
                value={value.banlist}
                options={banlistOptions}
                onChange={(banlist) => update({ banlist })}
                allowClear={false}
              />
            </label>
            <label className={styles.field} htmlFor="match-advanced-duel-rule">
              {tRoom("DuelRules")}
              <Select<string>
                id="match-advanced-duel-rule"
                data-testid="match-advanced-duel-rule"
                aria-label={tRoom("DuelRules")}
                value={value.duelRule}
                options={duelRuleOptions}
                onChange={(duelRule) => update({ duelRule })}
              />
            </label>
          </>
        )}
        <div className={styles.checks}>
          <Checkbox
            data-testid="match-advanced-no-check-deck"
            checked={value.noCheckDeck}
            onChange={(event) => update({ noCheckDeck: event.target.checked })}
          >
            {tRoom("NoDeckCheck")}
          </Checkbox>
          <Checkbox
            data-testid="match-advanced-no-shuffle-deck"
            checked={value.noShuffleDeck}
            onChange={(event) =>
              update({ noShuffleDeck: event.target.checked })
            }
          >
            {tRoom("NoShuffleDeck")}
          </Checkbox>
        </div>
      </div>
      <div className={styles.preview} aria-live="polite">
        <span>{t("FinalRoomPassword")}</span>
        <output data-testid="match-advanced-preview">{password || "—"}</output>
        <span className={styles.counter} data-invalid={tooLong || undefined}>
          {t("PasswordLength", {
            length: password.length,
            max: ROOM_CODE_MAX_LENGTH,
          })}
        </span>
      </div>
      {issues.length > 0 && (
        <ul
          className={styles.issues}
          role="alert"
          data-testid="match-advanced-issues"
        >
          {[...new Set(issues.map(describeIssue))].map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
