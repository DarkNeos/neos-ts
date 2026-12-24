import { CheckOutlined, LockOutlined } from "@ant-design/icons";
import classnames from "classnames";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSnapshot } from "valtio";

import { ygopro } from "@/api";
import { duelSelection } from "@/stores/duelSelection";
import { fieldInteraction } from "@/stores/fieldCards";
import { fieldSelection } from "@/stores/fieldSelection";
import { tributeContribution } from "@/stores/selectionRules";
import { Button } from "@/ui/controls";
import i18next from "@/ui/I18N/resources";
import { YgoCard } from "@/ui/Shared";

import { cancelOnRightClick } from "../../cancelOnRightClick";
import { showCardModal } from "../../Message/CardModal";
import { useDecisionPriority } from "../../useDecisionPriority";
import { usePanelBounds } from "../../usePanelBounds";
import styles from "./index.module.scss";
import { describeLocation } from "./location";
import { usePickerBoard } from "./usePickerBoard";

export const FieldSelection = () => {
  const field = useSnapshot(fieldSelection);
  const state = useSnapshot(duelSelection.state);
  const { t: i18n } = useTranslation("Menu");
  const options = useSnapshot(fieldInteraction).active
    ? state.request
    : undefined;
  const [bar, setBar] = useState<HTMLDivElement | null>(null);
  usePanelBounds(bar, "--duel-field-choice-height");
  const other = new Set(field.other);
  const required = new Set(field.mandatory);
  const mixed = !!(other.size || required.size);
  const gallery = mixed || !!field.effects.length;
  const slots =
    options && gallery
      ? [
          ...options.selectables.filter((_, i) => !other.has(i)),
          ...options.mustSelects.filter((_, i) => !required.has(i)),
        ].flatMap(({ location }) => (location ? [location] : []))
      : [];
  const touch = usePickerBoard(gallery ? bar : null, slots);
  useDecisionPriority(options);
  if (!options) return null;
  // The extra field thumbnails share the board's actions. Keep them out of
  // the Agent's list of off-field responses.
  const indices =
    touch && mixed
      ? [...options.selectables.keys()]
      : [...field.effects, ...field.other];
  const mandatory =
    touch && mixed ? [...options.mustSelects.keys()] : field.mandatory;
  const controls = duelSelection.controls(state.id);
  const incremental = options.single;
  const cancelable = options.cancelable && !(incremental && options.finishable);
  const progress = incremental
    ? i18next.t("Duel:Cards", {
        count: options.selectables.filter((option) => option.selected).length,
      })
    : options.selectionKind === "tribute"
    ? `${tributeContribution(
        state.selected.map((i) => options.selectables[i]),
      )} / ${options.min}`
    : options.selectionKind === "sum"
    ? `${i18next.t("Duel:Cards", {
        count: state.selected.length + options.mustSelects.length,
      })} · ${options.totalLevels}${options.overflow ? "+" : ""}`
    : `${state.selected.length} / ${
        options.min === options.max
          ? options.max
          : `${options.min}–${options.max}`
      }`;
  return (
    <div
      ref={setBar}
      className={classnames(styles.bar, { [styles.gallery]: gallery })}
      data-testid="field-selection"
      data-select-single={!!incremental}
      data-select-is-chain={!!options.isChain}
      onContextMenu={cancelOnRightClick(
        cancelable ? () => controls.cancel() : undefined,
      )}
      role="region"
      aria-label={i18next.t("Duel:FieldSelection")}
    >
      <span>{field.hint}</span>
      <span
        className={styles.progress}
        aria-live="polite"
        data-testid="field-selection-progress"
      >
        {progress}
      </span>
      {gallery && (
        <div
          key={state.id}
          data-testid="field-selection-choices"
          className={styles.choices}
          aria-label={i18next.t("Duel:Choices")}
        >
          {mandatory.map((index) => {
            const card = options.mustSelects[index];
            return (
              <Button key={`must-${index}`} onClick={() => showCardModal(card)}>
                {touch && (
                  <>
                    <YgoCard
                      className={styles.art}
                      code={card.meta.id}
                      loading="lazy"
                    />
                    <span className={styles.badge} aria-hidden>
                      <LockOutlined />
                    </span>
                  </>
                )}
                <span>
                  {i18next.t("Duel:Mandatory")} ·{" "}
                  {describeLocation(card.location)} ·{" "}
                  {card.meta.text.name || i18next.t("Duel:UnknownCard")}
                </span>
              </Button>
            );
          })}
          {indices.map((index) => {
            const card = options.selectables[index];
            const inSlot = field.effects.includes(index);
            const selected = !!card.selected || state.selected.includes(index);
            return (
              <Button
                key={index}
                data-testid={
                  inSlot || other.has(index)
                    ? "duel-select-card-option"
                    : "field-selection-target"
                }
                data-card-response={card.response}
                data-card-code={card.meta.id}
                data-card-controller={card.location?.controller}
                data-card-sequence={card.location?.sequence}
                data-card-zone={
                  card.location && ygopro.CardZone[card.location.zone]
                }
                aria-pressed={selected}
                icon={!touch && selected && <CheckOutlined />}
                type={selected ? "primary" : "default"}
                disabled={!duelSelection.canChoose(index)}
                onClick={() => {
                  if (!controls.current()) return;
                  showCardModal(card);
                  if (!inSlot) fieldSelection.effects = [];
                  controls.pick(index);
                }}
              >
                {touch && (
                  <YgoCard
                    className={styles.art}
                    code={card.meta.id}
                    targeted={card.targeted}
                    disabled={card.disabled}
                    loading="lazy"
                  />
                )}
                {touch && selected && (
                  <span
                    className={styles.badge}
                    data-testid="duel-select-card-mark"
                    aria-hidden
                  >
                    <CheckOutlined />
                  </span>
                )}
                <span>
                  {touch && !inSlot && (
                    <span className={styles.location}>
                      {describeLocation(card.location)}
                    </span>
                  )}
                  {inSlot
                    ? card.effectDesc ||
                      i18next.t("Duel:Effect", {
                        index: field.effects.indexOf(index) + 1,
                      })
                    : [
                        !touch && describeLocation(card.location),
                        card.meta.text.name || i18next.t("Duel:UnknownCard"),
                        card.effectDesc,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                  {card.selected && ` · ${i18next.t("Duel:Undoable")}`}
                </span>
              </Button>
            );
          })}
        </div>
      )}
      {options.isChain &&
        !field.effects.length &&
        state.selected.length > 0 && (
          <span className={styles.effect}>
            {options.selectables[state.selected[0]].effectDesc}
          </span>
        )}
      {cancelable && (
        <Button
          data-testid="field-selection-cancel"
          onClick={() => controls.cancel()}
        >
          {i18next.t("Menu:Cancel")}
        </Button>
      )}
      {(!incremental || options.finishable) && (
        <Button
          data-testid="field-selection-submit"
          type="primary"
          disabled={!incremental && !state.valid}
          onClick={() => (incremental ? controls.finish() : controls.submit())}
        >
          {incremental ? i18n("SelectionComplete") : i18next.t("Duel:Confirm")}
        </Button>
      )}
    </div>
  );
};
