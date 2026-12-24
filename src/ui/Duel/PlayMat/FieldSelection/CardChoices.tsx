import { CheckOutlined, LockOutlined } from "@ant-design/icons";
import classnames from "classnames";
import { useSnapshot } from "valtio";

import { ygopro } from "@/api";
import type { CardSelectionOption } from "@/stores/cardSelectionTypes";
import { duelSelection } from "@/stores/duelSelection";
import { fieldSelection } from "@/stores/fieldSelection";
import { Button, Tooltip } from "@/ui/controls";
import i18next from "@/ui/I18N/resources";
import { YgoCard } from "@/ui/Shared";

import { showCardModal } from "../../Message/CardModal";
import { isTouchDuel } from "../../useDecisionPriority";
import styles from "./index.module.scss";
import { describeLocation } from "./location";
import { usePickerScroll } from "./usePickerScroll";

function choiceLabel(...parts: (string | false | undefined)[]) {
  return parts.filter(Boolean).join(" · ");
}

// A stack can offer several effects from the same card, just like a field
// slot. Preserve the original candidate indices when displaying them together.
function groupEffects(cards: readonly Pick<CardSelectionOption, "location">[]) {
  const groups = new Map<string | number, number[]>();
  cards.forEach(({ location }, index) => {
    const key = location
      ? [
          location.controller,
          location.zone,
          location.sequence,
          location.is_overlay ? location.overlay_sequence : "-",
        ].join("/")
      : index;
    const group = groups.get(key);
    if (group) group.push(index);
    else groups.set(key, [index]);
  });
  const effectNumbers: (number | undefined)[] = [];
  const order = [...groups.values()].flatMap((group) => {
    if (group.length > 1)
      group.forEach((index, i) => {
        effectNumbers[index] = i + 1;
      });
    return group;
  });
  return { order, effectNumbers };
}

interface CardChoicesProps {
  kind: "mixed" | "effects" | "dialog";
}

export function CardChoices({ kind }: CardChoicesProps) {
  const field = useSnapshot(fieldSelection);
  const state = useSnapshot(duelSelection.state);
  const options = state.request;
  const gallery = kind !== "effects";
  const dialog = kind === "dialog";
  const singlePick =
    gallery && options?.max === 1
      ? state.selected[0] ?? (dialog ? undefined : field.effects[0])
      : undefined;
  const { choices, picked, track } = usePickerScroll(
    gallery ? state.id : undefined,
    // Keep a partially visible dialog option under the mouse between
    // clicks. The current pick will still be revealed on resize.
    dialog && !isTouchDuel() ? undefined : singlePick,
    field.fieldTapVersion,
  );
  if (!options) return null;
  const controls = duelSelection.controls(state.id);
  const other = new Set(field.other);
  const effects = new Set(field.effects);
  const selectedIndices = new Set(state.selected);
  const { order, effectNumbers } = options.isChain
    ? groupEffects(options.selectables)
    : { order: [...options.selectables.keys()], effectNumbers: [] };
  // A duplicate image of a board target must not introduce a second Agent action.
  const indices = gallery ? order : field.effects;
  const mandatory = gallery ? options.mustSelects : [];
  return (
    <>
      <div
        key={state.id}
        ref={choices}
        data-testid="field-selection-choices"
        className={styles.choices}
        aria-label={i18next.t("Duel:Choices")}
      >
        {mandatory.map((card, index) => {
          const caption = choiceLabel(
            i18next.t("Duel:Mandatory"),
            describeLocation(card.location),
          );
          const label = `${caption} · ${
            card.meta.text.name || i18next.t("Duel:UnknownCard")
          }`;
          return (
            <Button
              key={`must-${index}`}
              data-testid="duel-select-card-mandatory-option"
              data-card-code={card.meta.id}
              data-card-response={card.response}
              aria-label={label}
              onClick={() => showCardModal(card)}
            >
              <YgoCard
                className={classnames(
                  styles.art,
                  "neos-choice neos-choice-checked",
                )}
                code={card.meta.id}
                targeted={card.targeted}
                loading="lazy"
              />
              <span className={styles.badge} aria-hidden>
                <LockOutlined />
              </span>
              <span>{caption}</span>
            </Button>
          );
        })}
        {indices.map((index) => {
          const card = options.selectables[index];
          const inSlot = !dialog && effects.has(index);
          const effectNumber =
            effectNumbers[index] ??
            (inSlot ? field.effects.indexOf(index) + 1 : undefined);
          const effect = effectNumber
            ? i18next.t("Duel:Effect", { index: effectNumber })
            : undefined;
          const checked = selectedIndices.has(index);
          const selected = checked || (!dialog && !!card.selected);
          const location = describeLocation(card.location);
          const name = card.meta.text.name || i18next.t("Duel:UnknownCard");
          const undo = card.selected && i18next.t("Duel:Undoable");
          const label = choiceLabel(
            location,
            i18next.t("Duel:Candidate", { name, index: index + 1 }),
            card.effectDesc,
            undo,
          );
          const option = (
            <Button
              key={index}
              ref={index === singlePick ? picked : undefined}
              data-testid={
                dialog || inSlot || other.has(index)
                  ? "duel-select-card-option"
                  : "field-selection-target"
              }
              data-active-effect={inSlot || undefined}
              data-card-response={card.response}
              data-card-code={card.meta.id}
              data-card-controller={card.location?.controller}
              data-card-sequence={card.location?.sequence}
              data-card-zone-value={card.location?.zone}
              data-card-zone={
                card.location && ygopro.CardZone[card.location.zone]
              }
              aria-label={gallery ? choiceLabel(effect, label) : undefined}
              aria-pressed={selected}
              icon={!gallery && selected && <CheckOutlined />}
              type={selected ? "primary" : "default"}
              disabled={!dialog && !duelSelection.canChoose(index)}
              onDoubleClick={dialog ? () => controls.quick(index) : undefined}
              onClick={() => {
                if (!controls.current()) return;
                showCardModal(card);
                if (dialog) controls.toggle(index);
                else {
                  if (!inSlot) fieldSelection.effects = [];
                  controls.pick(index);
                }
              }}
            >
              {gallery && (
                <YgoCard
                  className={classnames(styles.art, "neos-choice", {
                    "neos-choice-checked": checked,
                    [styles.previous]: card.selected,
                  })}
                  code={card.meta.id}
                  targeted={card.targeted}
                  disabled={card.disabled}
                  loading="lazy"
                />
              )}
              {gallery && selected && (
                <span
                  className={styles.badge}
                  data-testid="duel-select-card-mark"
                  aria-hidden
                >
                  <CheckOutlined />
                </span>
              )}
              <span>
                {gallery && (
                  <span className={styles.location}>
                    {effect && (
                      <strong className={styles.effectNumber}>{effect}</strong>
                    )}
                    {location}
                  </span>
                )}
                {gallery
                  ? choiceLabel(
                      dialog &&
                        options.isChain &&
                        options.selectables.length === 1
                        ? undefined
                        : card.effectDesc,
                      undo,
                    )
                  : choiceLabel(effect, card.effectDesc, undo)}
              </span>
            </Button>
          );
          return dialog && card.effectDesc ? (
            <Tooltip key={index} title={card.effectDesc} placement="bottom">
              {option}
            </Tooltip>
          ) : (
            option
          );
        })}
      </div>
      {gallery && (
        <div
          ref={track}
          data-testid="field-selection-scroll-track"
          className={styles.track}
          aria-hidden
          hidden
        >
          <div />
        </div>
      )}
    </>
  );
}
