import { CheckOutlined, LockOutlined } from "@ant-design/icons";
import classnames from "classnames";
import { useTranslation } from "react-i18next";
import { useSnapshot } from "valtio";

import { Region, ygopro } from "@/api";
import { fetchStrings } from "@/api";
import { matStore } from "@/stores";
import type { CardSelectionProcess } from "@/stores/cardSelectionProcess";
import type { CardSelectionOption as Option } from "@/stores/cardSelectionTypes";
import { tributeContribution } from "@/stores/selectionRules";
import { Button, Space, Tooltip } from "@/ui/controls";
import i18next from "@/ui/I18N/resources";

export type { CardSelectionOption as Option } from "@/stores/cardSelectionTypes";
import { ScrollableArea, YgoCard } from "@/ui/Shared";

import { CardChoices } from "../../PlayMat/FieldSelection/CardChoices";
import picker from "../../PlayMat/FieldSelection/index.module.scss";
import { useDecisionPriority } from "../../useDecisionPriority";
import { groupBy } from "../../utils";
import { showCardModal } from "../CardModal";
import { NeosModal } from "../NeosModal";
import styles from "./index.module.scss";

export interface SelectCardsModalProps {
  process: CardSelectionProcess<Option>;
}

export const SelectCardsModal: React.FC<SelectCardsModalProps> = ({
  process,
}) => {
  const state = useSnapshot(process.state);
  useDecisionPriority(state.request);
  const hint = useSnapshot(matStore.hint);
  const { t: i18n } = useTranslation("SelectCardModal");
  if (!state.active || !state.request) return null;
  const {
    min,
    max,
    horizontal,
    single,
    selecteds = [],
    selectables,
    mustSelects,
    cancelable,
    finishable,
    isChain = false,
  } = state.request;
  // 分组只调整展示顺序；勾选仍取原候选索引，响应仍使用服务器序号。
  // card.selected 展示累计已选的边框，checked 只表示玩家本次勾选。
  const controls = process.controls(state.id);
  const grouped = horizontal
    ? []
    : groupBy(selectables, (option) => option.location?.zone!);
  const multipleZones = grouped.length > 1;
  const preHintMsg = hint.esHint || "";
  const selectHintMsg = hint.esSelectHint || i18next.t("Duel:SelectCards");
  const count = state.selected.length;
  // Only ordinary count requests describe the cards checked in this dialog.
  // The server can offer fewer candidates than its maximum.
  const countOnly =
    state.request.selectionKind === "count" &&
    !single &&
    !isChain &&
    mustSelects.length === 0;
  const limit = countOnly ? Math.min(max, selectables.length) : max;
  const ranged = countOnly && min < limit && limit > 1;
  const minMaxText = min === limit ? min : `${min}-${limit}`;
  let selectionProgress = `${count} / ${single ? 1 : minMaxText}`;
  if (state.request.selectionKind === "tribute") {
    selectionProgress = `${tributeContribution(
      state.selected.map((i) => selectables[i]),
    )} / ${min}`;
  } else if (ranged) {
    if (count < min)
      selectionProgress = i18n("ChooseRange", { count, min, max: limit });
    else if (count < limit)
      selectionProgress = i18n("CanSelectMore", { count, more: limit - count });
    else if (count === limit)
      selectionProgress = i18n("LimitReached", { count });
    else
      selectionProgress = i18n("DeselectExcess", {
        count,
        excess: count - limit,
      });
  }
  const progress = (
    <p
      className={classnames(styles.progress, ranged && styles.range)}
      data-testid="duel-select-card-progress"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <span>{selectionProgress}</span>
      {mustSelects.length > 0 && (
        <span
          aria-label={i18next.t("Duel:Required", {
            count: mustSelects.length,
          })}
        >
          <LockOutlined aria-hidden /> {mustSelects.length}
        </span>
      )}
    </p>
  );
  const [submitText, finishText, cancelText] = [1211, 1296, 1295].map((n) =>
    fetchStrings(Region.System, n),
  );
  return (
    <NeosModal
      movable
      dock
      rootClassName="duel-card-choice"
      className={horizontal ? picker.dialog : styles.choice}
      transitionName=""
      maskTransitionName=""
      title={
        <>
          <span>{preHintMsg}</span>
          {preHintMsg && " "}
          <span>{selectHintMsg}</span>
          {single && max > 1 && (
            <span>
              {" "}
              · {minMaxText} {i18n("Cards")}
            </span>
          )}
        </>
      }
      width={"38.25rem"}
      okButtonProps={{
        disabled: !state.valid,
      }}
      open={state.active}
      onRightClickCancel={cancelable ? () => controls.cancel() : undefined}
      footer={
        <>
          {horizontal && progress}
          {cancelable && (
            <Button
              data-testid="duel-select-card-cancel"
              onClick={() => controls.cancel()}
            >
              {cancelText}
            </Button>
          )}
          {finishable && (
            <Button
              data-testid="duel-select-card-finish"
              type="primary"
              onClick={() => controls.finish()}
            >
              {finishText}
            </Button>
          )}
          <Button
            data-testid="duel-select-card-submit"
            type="primary"
            disabled={!state.valid}
            onClick={() => controls.submit()}
          >
            {ranged
              ? i18n("ConfirmCount", { action: submitText, count })
              : submitText}
          </Button>
        </>
      }
    >
      <Space
        className={horizontal ? picker.gallery : styles.picker}
        data-testid="duel-select-cards-modal"
        data-select-min={min}
        data-select-max={max}
        data-select-single={single}
        data-select-is-chain={isChain}
        data-select-cancelable={cancelable}
        data-select-finishable={finishable}
        direction="vertical"
        style={{ width: "100%", overflow: "hidden" }}
      >
        {!horizontal && progress}
        {horizontal ? (
          <CardChoices kind="dialog" />
        ) : (
          <ScrollableArea maxHeight="50vh" className={styles.groups}>
            {mustSelects.length > 0 && (
              <section
                className={styles.container}
                data-testid="duel-select-card-mandatory"
              >
                <h3 className={styles["group-title"]}>
                  {fetchStrings(Region.System, 212)}
                </h3>
                <div className={styles["check-group"]}>
                  {mustSelects.map((card, i) => (
                    <Tooltip title={card.effectDesc} placement="bottom" key={i}>
                      <button
                        type="button"
                        className={classnames(
                          styles.option,
                          styles["mandatory-card"],
                        )}
                        data-testid="duel-select-card-mandatory-option"
                        data-card-code={card.meta.id}
                        data-card-response={card.response}
                        aria-label={i18next.t("Duel:RequiredDetails", {
                          name:
                            card.meta.text.name ||
                            i18next.t("Duel:UnknownCard"),
                        })}
                        onClick={() => showCardModal(card)}
                      >
                        <span
                          className={classnames(
                            styles["check-card"],
                            "neos-choice neos-choice-checked",
                          )}
                        >
                          <YgoCard
                            code={card.meta.id}
                            targeted={card.targeted}
                            className={styles.card}
                          />
                        </span>
                        <LockOutlined
                          className={styles["mandatory-lock"]}
                          aria-hidden
                        />
                      </button>
                    </Tooltip>
                  ))}
                </div>
              </section>
            )}
            {grouped.map(([zone, cards]) => (
              <CardZoneGroup zone={zone} horizontal={multipleZones} key={zone}>
                <div
                  className={classnames(styles["check-group"], {
                    [styles["horizontal-group"]]: multipleZones,
                  })}
                >
                  {cards.map((card) => {
                    const index = selectables.indexOf(card);
                    const checked = state.selected.includes(index);
                    return (
                      <Tooltip
                        title={card.effectDesc}
                        placement="bottom"
                        key={index}
                      >
                        <button
                          type="button"
                          className={styles.option}
                          data-testid="duel-select-card-option"
                          aria-label={`${i18next.t("Duel:Candidate", {
                            name:
                              card.meta.text.name ||
                              i18next.t("Duel:UnknownCard"),
                            index: index + 1,
                          })}${card.effectDesc ? `，${card.effectDesc}` : ""}${
                            card.selected ? i18next.t("Duel:Undo") : ""
                          }`}
                          aria-pressed={checked}
                          disabled={!process.canChoose(index)}
                          data-card-code={card.meta.id}
                          data-card-controller={card.location?.controller}
                          data-card-zone={
                            card.location?.zone === undefined
                              ? undefined
                              : ygopro.CardZone[card.location.zone]
                          }
                          data-card-zone-value={card.location?.zone}
                          data-card-sequence={card.location?.sequence}
                          data-card-response={card.response}
                          onDoubleClick={() => controls.quick(index)}
                          onClick={() => {
                            showCardModal(card);
                            controls.toggle(index);
                          }}
                        >
                          <span
                            className={classnames(
                              styles["check-card"],
                              "neos-choice",
                              {
                                [styles.selected]: card.selected,
                                "neos-choice-checked": checked,
                              },
                            )}
                          >
                            <YgoCard
                              code={card.meta.id}
                              targeted={card.targeted}
                              disabled={card.disabled}
                              className={styles.card}
                            />
                          </span>
                          {(checked || card.selected) && (
                            <span
                              data-testid="duel-select-card-mark"
                              className={styles["selection-badge"]}
                              aria-hidden="true"
                            >
                              {checked ? <CheckOutlined aria-hidden /> : "↶"}
                            </span>
                          )}
                        </button>
                      </Tooltip>
                    );
                  })}
                </div>
              </CardZoneGroup>
            ))}
          </ScrollableArea>
        )}
        {selecteds.length > 0 && (
          <section>
            <h3 className={styles["group-title"]}>
              {fetchStrings(Region.System, 212)}
            </h3>
            <div className={styles["check-group"]}>
              {selecteds.map((card, i) => (
                <Tooltip
                  title={card.effectDesc}
                  placement="bottom"
                  key={grouped.length + i}
                >
                  <button
                    type="button"
                    className={styles.option}
                    data-testid="duel-select-card-selected-option"
                    data-card-code={card.meta.id}
                    data-card-response={card.response}
                    aria-label={i18next.t("Duel:SelectedDetails", {
                      name:
                        card.meta.text.name || i18next.t("Duel:UnknownCard"),
                    })}
                    onClick={() => showCardModal(card)}
                  >
                    <span
                      className={classnames(
                        styles["check-card"],
                        styles.selected,
                      )}
                    >
                      <YgoCard
                        code={card.meta.id}
                        targeted={card.targeted}
                        className={styles.card}
                      />
                    </span>
                  </button>
                </Tooltip>
              ))}
            </div>
          </section>
        )}
      </Space>
    </NeosModal>
  );
};

const CardZoneGroup: React.FC<
  React.PropsWithChildren<{
    zone: ygopro.CardZone;
    horizontal: boolean;
  }>
> = ({ zone, horizontal, children }) => {
  const label = fetchStrings(Region.System, zone + 1000);

  return (
    <section
      className={styles.container}
      data-testid="duel-select-card-group"
      data-card-zone={ygopro.CardZone[zone]}
      aria-label={label}
    >
      {horizontal && <h3 className={styles["group-title"]}>{label}</h3>}
      <div
        className={horizontal ? styles["row-viewport"] : undefined}
        data-testid="duel-select-card-row"
      >
        {horizontal ? (
          <ScrollableArea
            className={styles["row-content"]}
            scrollProps={{
              tabIndex: 0,
              options: {
                overflow: { x: "scroll", y: "hidden" },
                scrollbars: {
                  autoHide: "never",
                  theme: "os-theme-light",
                },
              },
            }}
          >
            {children}
          </ScrollableArea>
        ) : (
          children
        )}
      </div>
    </section>
  );
};
