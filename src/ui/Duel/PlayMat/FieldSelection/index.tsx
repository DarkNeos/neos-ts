import { CheckOutlined } from "@ant-design/icons";
import { useTranslation } from "react-i18next";
import { useSnapshot } from "valtio";

import { ygopro } from "@/api";
import { duelSelection } from "@/stores/duelSelection";
import { fieldInteraction } from "@/stores/fieldCards";
import { chooseFieldCandidate, fieldSelection } from "@/stores/fieldSelection";
import { tributeContribution } from "@/stores/selectionRules";
import { Button } from "@/ui/controls";

import { cancelOnRightClick } from "../../cancelOnRightClick";
import { showCardModal } from "../../Message/CardModal";
import { useDecisionPriority } from "../../useDecisionPriority";
import styles from "./index.module.scss";
import { describeLocation } from "./location";

export const FieldSelection = () => {
  const field = useSnapshot(fieldSelection);
  const state = useSnapshot(duelSelection.state);
  const { t: i18n } = useTranslation("Menu");
  const options = useSnapshot(fieldInteraction).active
    ? state.request
    : undefined;
  useDecisionPriority(options);
  if (!options) return null;
  const incremental = options.single;
  const cancelable = options.cancelable && !(incremental && options.finishable);
  const progress = incremental
    ? `${options.selectables.filter((option) => option.selected).length} 张`
    : options.selectionKind === "tribute"
    ? `${tributeContribution(
        state.selected.map((i) => options.selectables[i]),
      )} / ${options.min}`
    : options.selectionKind === "sum"
    ? `${state.selected.length + options.mustSelects.length} 张 · ${
        options.totalLevels
      }${options.overflow ? "+" : ""}`
    : `${state.selected.length} / ${
        options.min === options.max
          ? options.max
          : `${options.min}–${options.max}`
      }`;
  return (
    <div
      className={styles.bar}
      data-testid="field-selection"
      data-select-single={!!incremental}
      data-select-is-chain={!!options.isChain}
      onContextMenu={cancelOnRightClick(
        cancelable ? () => duelSelection.cancel() : undefined,
      )}
      role="region"
      aria-label="场上选卡"
    >
      <span>{field.hint}</span>
      <span data-testid="field-selection-progress">{progress}</span>
      {(field.other.length > 0 ||
        field.mandatory.length > 0 ||
        field.effects.length > 0) && (
        <div className={styles.choices} aria-label="候选卡与效果">
          {field.mandatory.map((index) => {
            const card = options.mustSelects[index];
            return (
              <Button key={`must-${index}`} onClick={() => showCardModal(card)}>
                必选 · {describeLocation(card.location)} ·{" "}
                {card.meta.text.name || "未知卡片"}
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
                  showCardModal(card);
                  if (!inSlot) fieldSelection.effects = [];
                  chooseFieldCandidate(index);
                }}
              >
                {inSlot
                  ? card.effectDesc ||
                    `效果 ${field.effects.indexOf(index) + 1}`
                  : [
                      describeLocation(card.location),
                      card.meta.text.name || "未知卡片",
                      card.effectDesc,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                {card.selected && " · 可撤销"}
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
          onClick={() => duelSelection.cancel()}
        >
          取消
        </Button>
      )}
      {(!incremental || options.finishable) && (
        <Button
          data-testid="field-selection-submit"
          type="primary"
          disabled={!incremental && !state.valid}
          onClick={() =>
            incremental
              ? duelSelection.finishSelection()
              : duelSelection.submit()
          }
        >
          {incremental ? i18n("SelectionComplete") : "确认"}
        </Button>
      )}
    </div>
  );
};
