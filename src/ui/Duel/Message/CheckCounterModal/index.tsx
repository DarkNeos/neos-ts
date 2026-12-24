import { useSnapshot } from "valtio";

import { fetchCard, fetchStrings, Region } from "@/api";
import { counterState } from "@/service/duel/counters";
import { validCounterPayment } from "@/stores/counterPayment";
import { Button, InputNumber } from "@/ui/controls";
import i18next from "@/ui/I18N/resources";
import { YgoCard } from "@/ui/Shared";

import fieldStyles from "../../PlayMat/FieldSelection/index.module.scss";
import { describeLocation } from "../../PlayMat/FieldSelection/location";
import { useDecisionPriority } from "../../useDecisionPriority";
import { useFieldChoiceBounds } from "../../usePanelBounds";
import { NeosModal } from "../NeosModal";
import styles from "./index.module.scss";

export const CheckCounterModal = () => {
  const { request, payment, focused, onBoard, other } =
    useSnapshot(counterState);
  const setBar = useFieldChoiceBounds();
  useDecisionPriority(onBoard ? payment?.id : undefined);
  if (!request || !payment) return null;
  const { counts } = payment.state;
  const { min } = request;
  const options = request.options;
  const sum = counts.reduce((total, n) => total + n, 0);
  const name = fetchStrings(
    Region.Counter,
    `0x${request.counterType.toString(16)}`,
  );
  const title = i18next.t("Duel:Remove", { count: min, name });
  const set = payment.set;
  const confirm = payment.submit;
  const input = (index: number) => (
    <InputNumber
      className={styles["input-number"]}
      aria-label={i18next.t("Duel:Amount")}
      min={0}
      max={options[index].max}
      precision={0}
      value={counts[index]}
      onChange={(value) => set(index, value ?? 0)}
    />
  );
  const submit = (
    <Button
      type="primary"
      disabled={!validCounterPayment(counts, request)}
      onClick={() => confirm()}
    >
      {onBoard ? i18next.t("Duel:Confirm") : i18next.t("Duel:Done")}
    </Button>
  );
  if (onBoard)
    return (
      <div
        ref={setBar}
        className={fieldStyles.bar}
        role="region"
        aria-label={i18next.t("Duel:RemoveCounters")}
        data-testid="field-counter"
      >
        <span>{title}</span>
        <span>
          {sum} / {min}
        </span>
        {other.length > 0 && (
          <div className={fieldStyles.choices}>
            {other.map((i) => (
              <Button
                key={i}
                onClick={() => {
                  if (payment.current()) counterState.focused = i;
                }}
              >
                {describeLocation(options[i].location)} ·{" "}
                {fetchCard(options[i].code).text.name ||
                  i18next.t("Duel:UnknownCard")}
              </Button>
            ))}
          </div>
        )}
        {focused >= 0 && (
          <label>
            {describeLocation(options[focused].location)} {input(focused)}
          </label>
        )}
        {submit}
      </div>
    );
  return (
    <NeosModal movable title={title} open footer={submit}>
      <div className={styles.container}>
        {options.map((option, i) => (
          <div key={i}>
            <YgoCard code={option.code} className={styles.card} />
            {input(i)}
          </div>
        ))}
      </div>
    </NeosModal>
  );
};

export { displayCheckCounterModal } from "@/service/duel/counters";
