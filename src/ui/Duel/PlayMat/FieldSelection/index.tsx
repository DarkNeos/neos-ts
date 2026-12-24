import { DownOutlined, UpOutlined } from "@ant-design/icons";
import classnames from "classnames";
import { useLayoutEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSnapshot } from "valtio";

import { duelSelection } from "@/stores/duelSelection";
import { fieldInteraction } from "@/stores/fieldCards";
import { fieldSelection } from "@/stores/fieldSelection";
import { tributeContribution } from "@/stores/selectionRules";
import { Button } from "@/ui/controls";
import i18next from "@/ui/I18N/resources";

import { cancelOnRightClick } from "../../cancelOnRightClick";
import { useDecisionPriority } from "../../useDecisionPriority";
import { usePanelBounds } from "../../usePanelBounds";
import { CardChoices } from "./CardChoices";
import styles from "./index.module.scss";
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
  const gallery = !!(other.size || required.size);
  const hasChoices = gallery || !!field.effects.length;
  const slots =
    options && gallery
      ? [
          ...options.selectables.filter((_, i) => !other.has(i)),
          ...options.mustSelects.filter((_, i) => !required.has(i)),
        ].flatMap(({ location }) => (location ? [location] : []))
      : [];
  const [folded, setFolded] = useState(false);
  const { touch, crowded, centered } = usePickerBoard(
    gallery ? bar : null,
    slots,
    folded,
  );
  // A direct tap can select a card or ask which effect to use.
  useLayoutEffect(
    () => setFolded(false),
    [state.id, field.fieldTapVersion, touch],
  );
  const expanded = gallery && !folded;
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
      className={classnames(styles.bar, {
        [styles.gallery]: expanded,
        [styles.betweenRows]: expanded && centered,
      })}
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
      {gallery && (!touch || crowded) && (
        <Button
          aria-expanded={!folded}
          aria-label={i18next.t(
            folded ? "WaitRoom:Expand" : "WaitRoom:Collapse",
          )}
          data-testid="field-selection-toggle"
          icon={folded ? <UpOutlined /> : <DownOutlined />}
          onClick={() => setFolded(!folded)}
        />
      )}
      {hasChoices && !folded && (
        <CardChoices kind={gallery ? "mixed" : "effects"} />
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
