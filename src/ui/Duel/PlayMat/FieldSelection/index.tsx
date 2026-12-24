import { CheckOutlined } from "@ant-design/icons";
import { useTranslation } from "react-i18next";
import { useSnapshot } from "valtio";

import { ygopro } from "@/api";
import { duelSelection } from "@/stores/duelSelection";
import { fieldInteraction } from "@/stores/fieldCards";
import { fieldSelection } from "@/stores/fieldSelection";
import { tributeContribution } from "@/stores/selectionRules";
import { Button } from "@/ui/controls";
import i18next from "@/ui/I18N/resources";

import { cancelOnRightClick } from "../../cancelOnRightClick";
import { showCardModal } from "../../Message/CardModal";
import { useDecisionPriority } from "../../useDecisionPriority";
import { useFieldChoiceBounds } from "../../usePanelBounds";
import styles from "./index.module.scss";
import { describeLocation } from "./location";

export const FieldSelection = () => {
  const field = useSnapshot(fieldSelection);
  const state = useSnapshot(duelSelection.state);
  const { t: i18n } = useTranslation("Menu");
  const options = useSnapshot(fieldInteraction).active
    ? state.request
    : undefined;
  const setBar = useFieldChoiceBounds();
  useDecisionPriority(options);
  if (!options) return null;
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
      className={styles.bar}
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
      <span data-testid="field-selection-progress">{progress}</span>
      {(field.other.length > 0 ||
        field.mandatory.length > 0 ||
        field.effects.length > 0) && (
        <div className={styles.choices} aria-label={i18next.t("Duel:Choices")}>
          {field.mandatory.map((index) => {
            const card = options.mustSelects[index];
            return (
              <Button key={`must-${index}`} onClick={() => showCardModal(card)}>
                {i18next.t("Duel:Mandatory")} ·{" "}
                {describeLocation(card.location)} ·{" "}
                {card.meta.text.name || i18next.t("Duel:UnknownCard")}
              </Button>
            );
          })}
          {[...field.effects, ...field.other].map((index) => {
            const card = options.selectables[index];
            const inSlot = field.effects.includes(index);
            const selected = !!card.selected || state.selected.includes(index);
            return (
              <Button
                key={index}
                data-testid="duel-select-card-option"
                data-card-response={card.response}
                data-card-code={card.meta.id}
                data-card-controller={card.location?.controller}
                data-card-sequence={card.location?.sequence}
                data-card-zone={
                  card.location && ygopro.CardZone[card.location.zone]
                }
                aria-pressed={selected}
                icon={selected && <CheckOutlined />}
                type={selected ? "primary" : "default"}
                disabled={!duelSelection.canChoose(index)}
                onClick={() => {
                  if (!controls.current()) return;
                  showCardModal(card);
                  if (!inSlot) fieldSelection.effects = [];
                  controls.pick(index);
                }}
              >
                {inSlot
                  ? card.effectDesc ||
                    i18next.t("Duel:Effect", {
                      index: field.effects.indexOf(index) + 1,
                    })
                  : [
                      describeLocation(card.location),
                      card.meta.text.name || i18next.t("Duel:UnknownCard"),
                      card.effectDesc,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                {card.selected && ` · ${i18next.t("Duel:Undoable")}`}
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
