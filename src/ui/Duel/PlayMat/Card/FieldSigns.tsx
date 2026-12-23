import { fetchStrings, getCardDisplayName, Region, ygopro } from "@/api";
import { maskHintText } from "@/api/duelHints";
import {
  Attribute2StringCodeMap,
  TYPE_CONTINUOUS,
  TYPE_COUNTER,
  TYPE_EQUIP,
  TYPE_FIELD,
  TYPE_LINK,
  TYPE_PENDULUM,
  TYPE_QUICKPLAY,
  TYPE_RITUAL,
  TYPE_SPELL,
  TYPE_TRAP,
  TYPE_TUNER,
} from "@/common";
import { type CardType } from "@/stores";
import { fieldInspection } from "@/stores/fieldInspection";
import i18next from "@/ui/I18N/resources";

import { faceupField, linkDirections } from "../fieldGeometry";
import { useFieldRelations } from "../FieldRelationsProvider";
import styles from "./index.module.scss";

const changed = (value: number | undefined, original: number | undefined) =>
  value !== undefined && original !== undefined && value !== original;
const attributeGlyphs = Array.from(Attribute2StringCodeMap, (_, index) =>
  i18next.t(`Attribute:${index}`),
);
const raceName = (mask: number) => maskHintText(mask, "race");
export const FieldSigns = ({ card }: { card: CardType }) => {
  const data = card.meta.data,
    original = card.originalData;
  const monster = card.location.zone === ygopro.CardZone.MZONE;
  const type = data.type ?? 0;
  const scaleSide = [0, 6].includes(card.location.sequence) ? "left" : "right";
  const pendulum =
    !monster &&
    !!(type & TYPE_PENDULUM) &&
    !card.equipTarget &&
    !(type & (TYPE_EQUIP | TYPE_CONTINUOUS | TYPE_TRAP)) &&
    [0, 4, 6, 7].includes(card.location.sequence);
  const scale = scaleSide === "left" ? data.lscale : data.rscale;
  const originalScale =
    scaleSide === "left" ? original?.lscale : original?.rscale;
  const magicKind =
    type & TYPE_COUNTER
      ? "counter-trap"
      : type & TYPE_FIELD
      ? "field"
      : type & TYPE_EQUIP
      ? "equip"
      : type & TYPE_CONTINUOUS
      ? "continuous"
      : type & TYPE_QUICKPLAY
      ? "quickplay"
      : type & TYPE_RITUAL
      ? "ritual"
      : type & TYPE_TRAP
      ? "trap"
      : "spell";
  return (
    <>
      <div className={styles["field-signs"]}>
        {monster &&
          attributeGlyphs.map((glyph, i) =>
            (data.attribute ?? 0) & (2 ** i) ? (
              <span
                key={glyph}
                className={styles["attribute-sign"]}
                data-testid="field-card-attribute"
                data-attribute={2 ** i}
                data-changed={changed(data.attribute, original?.attribute)}
                title={`${
                  fetchStrings(
                    Region.System,
                    Attribute2StringCodeMap.get(2 ** i)!,
                  ) || glyph
                }${
                  changed(data.attribute, original?.attribute)
                    ? i18next.t("Duel:Changed")
                    : ""
                }`}
              >
                {glyph}
              </span>
            ) : null,
          )}
        {monster && changed(data.race, original?.race) && (
          <span
            data-testid="field-card-race"
            data-race={data.race}
            data-changed="true"
            title={i18next.t("Duel:RaceChanged", {
              race: raceName(data.race!),
            })}
          >
            <SignIcon kind="race" />
          </span>
        )}
        {monster && !!(type & TYPE_TUNER) && (
          <span
            data-testid="field-card-tuner"
            data-changed={
              original?.type !== undefined && !(original.type & TYPE_TUNER)
            }
            title={i18next.t("Duel:Tuner")}
          >
            <SignIcon kind="tuner" />
          </span>
        )}
        {!monster && !!(type & (TYPE_SPELL | TYPE_TRAP)) && (
          <span
            data-testid="field-card-spell-type"
            data-kind={magicKind}
            title={i18next.t(`Duel:${magicKind}`)}
          >
            <SignIcon kind={magicKind} />
          </span>
        )}
      </div>
      <RelationshipSigns card={card} />
      {pendulum && (
        <span
          className={styles["pendulum-scale"]}
          data-testid="field-card-scale"
          data-side={scaleSide}
          data-change={
            scale === undefined ||
            originalScale === undefined ||
            scale === originalScale
              ? "normal"
              : scale > originalScale
              ? "up"
              : "down"
          }
          title={i18next.t(
            scaleSide === "left" ? "Duel:LeftScale" : "Duel:RightScale",
          )}
        >
          <SignIcon kind="pendulum" />
          {scale ?? "?"}
        </span>
      )}
    </>
  );
};

const RelationshipSigns = ({ card }: { card: CardType }) => {
  const { relations: allRelations, inspected, pinned } = useFieldRelations();
  const relations = allRelations.filter(
    ({ source, target }) =>
      source.uuid === card.uuid || target.uuid === card.uuid,
  );
  if (!relations.length) return null;
  return (
    <div className={styles["relation-signs"]}>
      {relations.map(({ source, target, kind, number }) => {
        const outgoing = source.uuid === card.uuid;
        const role =
          kind === "chain"
            ? outgoing
              ? i18next.t("Duel:ChainSource")
              : i18next.t("Duel:ChainTarget")
            : kind === "equip"
            ? outgoing
              ? i18next.t("Duel:Equip")
              : i18next.t("Duel:Equipped")
            : outgoing
            ? i18next.t("Duel:Source")
            : i18next.t("Duel:EffectTarget");
        // 关联双方分别读取实时 alias，效果改名后的名称与各自详情一致。
        const sourceName = getCardDisplayName(
          source.meta,
          source.originalData,
        ).name;
        const targetName = getCardDisplayName(
          target.meta,
          target.originalData,
        ).name;
        const label = `${role} · ${number}：${sourceName ?? "?"} → ${
          target.code ? targetName ?? "?" : i18next.t("Duel:Set")
        }`;
        return (
          <button
            key={`${source.uuid}-${target.uuid}-${kind}-${number}`}
            type="button"
            data-testid={`field-card-${kind}-relation`}
            data-kind={kind}
            data-role={outgoing ? "source" : "target"}
            data-relation-number={number}
            data-source={source.uuid}
            data-target={target.uuid}
            data-active={source.uuid === inspected || target.uuid === inspected}
            aria-label={label}
            title={label}
            aria-pressed={pinned === card.uuid}
            onFocus={() => {
              fieldInspection.hovered = card.uuid;
            }}
            onBlur={() => {
              if (fieldInspection.hovered === card.uuid)
                fieldInspection.hovered = null;
            }}
            onClick={(event) => {
              event.stopPropagation();
              fieldInspection.pinned = pinned === card.uuid ? null : card.uuid;
            }}
          >
            <SignIcon kind={kind} />
            <span>{number}</span>
            <svg
              className={styles["relation-direction"]}
              viewBox="0 0 16 16"
              aria-hidden="true"
            >
              <path
                d={outgoing ? "M2 13 12 3M5 3h7v7" : "M13 2 3 12M3 5v7h7"}
              />
            </svg>
          </button>
        );
      })}
    </div>
  );
};

export const LinkArrows = ({ card }: { card: CardType }) => {
  if (
    !faceupField(card) ||
    card.location.zone !== ygopro.CardZone.MZONE ||
    !((card.meta.data.type ?? 0) & TYPE_LINK)
  )
    return null;
  const mask =
    card.meta.data.linkMarkers ??
    card.originalData?.linkMarkers ??
    card.meta.data.def ??
    0;
  return (
    <svg
      className={styles["link-arrows"]}
      viewBox="0 0 100 140"
      aria-label={i18next.t("Duel:Arrows")}
      data-testid="field-card-link-arrows"
    >
      {linkDirections
        .filter(({ bit }) => mask & bit)
        .map(({ bit, dx, dy, angle }) => (
          <path
            key={bit}
            data-direction={bit}
            d="M-6 5 0-5 6 5 0 2Z"
            transform={`translate(${50 + dx * 43} ${
              70 + dy * 61
            }) rotate(${angle})`}
          />
        ))}
    </svg>
  );
};

const signPaths: Record<string, string> = {
  race: "M7 3c0 9 10 9 10 18M17 3c0 9-10 9-10 18M8 5h8M9 9h6M9 15h6M8 19h8",
  tuner: "M7 3v7a5 5 0 0 0 10 0V3M12 15v6M9 21h6",
  equip: "m4 20 6-6M7 12l5 5M10 14l9-11 2 2-9 11",
  continuous: "M12 12C4-1-3 18 6 18c6 0 6-12 12-12 9 0 2 19-6 6Z",
  quickplay: "m14 2-9 12h7l-2 8 9-12h-7Z",
  field: "m3 8 9-5 9 5v10l-9 4-9-4ZM3 8l9 5 9-5M12 13v9",
  "counter-trap": "M20 6H9V2L3 9l6 7v-4h6v9h5Z",
  ritual: "M5 4h14l-2 10-5 3-5-3ZM12 17v4M8 21h8",
  trap: "M3 20 12 3l9 17ZM12 9v5M12 17v1",
  spell: "m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3Z",
  pendulum: "M12 2v11m0-5-7 10 7 4 7-4-7-10Z",
  target:
    "M9 3H3v6M15 3h6v6M3 15v6h6M15 21h6v-6M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z",
  chain:
    "m9 15 6-6M8 16l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M16 8l1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0",
};
const SignIcon = ({ kind }: { kind: string }) => (
  <svg viewBox="0 0 24 24" className={styles["stat-icon"]} aria-hidden="true">
    <path
      d={signPaths[kind]}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
