import {
  CheckOutlined,
  DownOutlined,
  LockOutlined,
  UpOutlined,
} from "@ant-design/icons";
import classnames from "classnames";
import { useLayoutEffect, useRef, useState } from "react";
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

function choiceLabel(...parts: (string | false | undefined)[]) {
  return parts.filter(Boolean).join(" · ");
}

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
  const hasChoices = mixed || !!field.effects.length;
  const slots =
    options && mixed
      ? [
          ...options.selectables.filter((_, i) => !other.has(i)),
          ...options.mustSelects.filter((_, i) => !required.has(i)),
        ].flatMap(({ location }) => (location ? [location] : []))
      : [];
  const [folded, setFolded] = useState(false);
  const { touch, crowded } = usePickerBoard(mixed ? bar : null, slots, folded);
  const gallery = mixed && touch;
  // A direct tap can select a card or ask which effect to use.
  useLayoutEffect(
    () => setFolded(false),
    [state.id, field.fieldTapVersion, touch],
  );
  const picked = useRef<HTMLButtonElement>(null);
  const singlePick =
    gallery && !folded && options?.max === 1
      ? state.selected[0] ?? field.effects[0]
      : undefined;
  useLayoutEffect(() => {
    const button = picked.current;
    const list = button?.parentElement;
    if (!button || !list) return;
    // Field taps and rotation can leave the check mark offscreen. Only
    // adjust on selection or layout changes, never while browsing the list.
    const reveal = () => {
      const top = button.offsetTop;
      if (
        top < list.scrollTop ||
        top + button.offsetHeight > list.scrollTop + list.clientHeight
      )
        list.scrollTop = top;
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(list);
    observer.observe(button);
    reveal();
    return () => observer.disconnect();
  }, [singlePick, state.id, field.fieldTapVersion]);
  useDecisionPriority(options);
  if (!options) return null;
  // The extra field thumbnails share the board's actions. Keep them out of
  // the Agent's list of off-field responses.
  const indices = gallery
    ? field.galleryOrder
    : [...field.effects, ...field.other];
  const mandatory = gallery ? [...options.mustSelects.keys()] : field.mandatory;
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
        [styles.gallery]: gallery && !folded,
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
      {gallery && crowded && (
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
        <div
          key={state.id}
          data-testid="field-selection-choices"
          className={styles.choices}
          aria-label={i18next.t("Duel:Choices")}
        >
          {mandatory.map((index) => {
            const card = options.mustSelects[index];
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
                aria-label={gallery ? label : undefined}
                onClick={() => showCardModal(card)}
              >
                {gallery && (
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
                <span>{gallery ? caption : label}</span>
              </Button>
            );
          })}
          {indices.map((index) => {
            const card = options.selectables[index];
            const inSlot = field.effects.includes(index);
            const effectNumber = field.effectNumbers[index];
            const effect = effectNumber
              ? i18next.t("Duel:Effect", { index: effectNumber })
              : undefined;
            const selected = !!card.selected || state.selected.includes(index);
            const location = describeLocation(card.location);
            const name = card.meta.text.name || i18next.t("Duel:UnknownCard");
            const undo = card.selected && i18next.t("Duel:Undoable");
            const label = choiceLabel(location, name, card.effectDesc, undo);
            return (
              <Button
                key={index}
                ref={index === singlePick ? picked : undefined}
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
                aria-label={gallery ? choiceLabel(effect, label) : undefined}
                aria-pressed={selected}
                icon={!gallery && selected && <CheckOutlined />}
                type={selected ? "primary" : "default"}
                disabled={!duelSelection.canChoose(index)}
                onClick={() => {
                  if (!controls.current()) return;
                  showCardModal(card);
                  if (!inSlot) fieldSelection.effects = [];
                  controls.pick(index);
                }}
              >
                {gallery && (
                  <YgoCard
                    className={styles.art}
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
                        <strong className={styles.effectNumber}>
                          {effect}
                        </strong>
                      )}
                      {location}
                    </span>
                  )}
                  {gallery
                    ? choiceLabel(card.effectDesc, undo)
                    : inSlot
                    ? choiceLabel(card.effectDesc || effect, undo)
                    : label}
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
