import { InfoCircleFilled } from "@ant-design/icons";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { fetchStrings, Region } from "@/api";
import {
  Attribute2StringCodeMap,
  Race2StringCodeMap,
  Type2StringCodeMap,
} from "@/common";
import {
  emptySearchConditions,
  type FtsConditions,
} from "@/middleware/sqlite/fts";
import {
  Button,
  InputNumber,
  type InputNumberProps,
  Select,
  Tooltip,
} from "@/ui/controls";
import { LobbyDialog } from "@/ui/Shared/LobbyDialog";

import styles from "./index.module.scss";

const levels = Array.from({ length: 12 }, (_, index) => ({
  value: index + 1,
  label: (index + 1).toString(),
}));

const lscales = Array.from({ length: 14 }, (_, index) => ({
  value: index,
  label: index.toString(),
}));

export const Filter: React.FC<{
  conditions: FtsConditions;
  onConfirm: (newConditons: FtsConditions) => void;
  onCancel: () => void;
}> = ({ conditions, onConfirm, onCancel }) => {
  const [newConditions, setNewConditions] = useState<FtsConditions>(conditions);
  const handleSelectChange =
    <T extends keyof FtsConditions>(key: T) =>
    (value: FtsConditions[T]) => {
      setNewConditions((prev) => {
        const next = { ...prev, [key]: value };
        if (!next.types.length) next.typeMatch = "any";
        return next;
      });
    };
  const genOptions = (map: Map<number, number>) =>
    Array.from(map.entries()).map(([key, value]) => ({
      value: key,
      label: fetchStrings(Region.System, value),
    }));

  const { t: i18n } = useTranslation("Filter");

  const T = [
    [genOptions(Attribute2StringCodeMap), i18n("Attribute"), "attributes"],
    [genOptions(Race2StringCodeMap), i18n("Race"), "races"],
    [genOptions(Type2StringCodeMap), i18n("Type"), "types"],
    [levels, i18n("Level"), "levels"],
    [lscales, i18n("PendulumScale"), "lscales"],
  ] as const;

  const handleInputNumberChange =
    (attibute: "atk" | "def", index: "min" | "max") =>
    (value: string | number | null) => {
      setNewConditions((prev) => ({
        ...prev,
        [attibute]: {
          ...prev[attibute],
          [index]: value === null ? null : Number(value),
        },
      }));
    };

  return (
    <LobbyDialog
      open
      title={i18n("CardFilter")}
      width={500}
      onCancel={onCancel}
      footer={
        <>
          <Button
            type="text"
            onClick={() => setNewConditions(emptySearchConditions)}
          >
            {i18n("BuildDeck:Clear")}
          </Button>
          <Button onClick={onCancel}>{i18n("Cancel")}</Button>
          <Button type="primary" onClick={() => onConfirm(newConditions)}>
            {i18n("Confirm")}
          </Button>
        </>
      }
    >
      <div className={styles.form}>
        {T.map(([options, title, key]) => (
          <Item title={title} key={key}>
            {key === "types" && (
              <div className={styles.typeMatch} role="group" aria-label={title}>
                {(["any", "all"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={(newConditions.typeMatch ?? "any") === mode}
                    disabled={newConditions.types.length < 2}
                    onClick={() => handleSelectChange("typeMatch")(mode)}
                  >
                    {i18n(mode === "any" ? "MatchAny" : "MatchAll")}
                  </button>
                ))}
              </div>
            )}
            <CustomSelect
              title={title}
              options={options}
              value={newConditions[key]}
              onChange={handleSelectChange(key)}
            />
          </Item>
        ))}
        <Item title={i18n("Attack")} showTip>
          <div className={styles.number}>
            <CustomInputNumber
              placeholder={i18n("Minimum")}
              onChange={handleInputNumberChange("atk", "min")}
              value={newConditions.atk.min}
            />
            <span className={styles.divider}>~</span>
            <CustomInputNumber
              placeholder={i18n("Maximum")}
              onChange={handleInputNumberChange("atk", "max")}
              value={newConditions.atk.max}
            />
          </div>
        </Item>
        <Item title={i18n("Defense")} showTip>
          <div className={styles.number}>
            <CustomInputNumber
              placeholder={i18n("Minimum")}
              onChange={handleInputNumberChange("def", "min")}
              value={newConditions.def.min}
            />
            <span className={styles.divider}>~</span>
            <CustomInputNumber
              placeholder={i18n("Maximum")}
              onChange={handleInputNumberChange("def", "max")}
              value={newConditions.def.max}
            />
          </div>
        </Item>
      </div>
    </LobbyDialog>
  );
};

/** 只支持输入整数 */
const CustomInputNumber = (props: InputNumberProps) => (
  <InputNumber
    {...props}
    formatter={(value) => (value !== undefined ? String(value) : "")}
    parser={(value = "") => {
      const parsedValue = value.replace(/[^\d-]/g, ""); // 允许数字和负号
      if (parsedValue === "-") return "-"; // 单独的负号允许通过
      return parsedValue;
    }}
    min={-2}
    max={1000000}
    step={100}
  />
);

const CustomSelect: React.FC<{
  title: string;
  options: {
    label: string;
    value: number;
  }[];
  value: number[];
  onChange: (values: number[]) => void;
}> = ({ title, options, value, onChange }) => {
  const { t: i18n } = useTranslation("Filter");
  return (
    <Select<number[]>
      aria-label={title}
      showSearch={false}
      mode="multiple"
      allowClear
      style={{ width: "100%" }}
      placeholder={i18n("Select")}
      options={options}
      value={value}
      onChange={onChange}
    />
  );
};

const Item: React.FC<
  React.PropsWithChildren<{ title: string; showTip?: boolean }>
> = ({ title, children, showTip = false }) => {
  const { t: i18n } = useTranslation("Filter");
  return (
    <div className={styles.item}>
      <div className={styles["item-name"]}>
        {title}
        {showTip && (
          <Tooltip title={i18n("UnknownStatHint")}>
            <InfoCircleFilled aria-hidden style={{ fontSize: "0.625rem" }} />
          </Tooltip>
        )}
      </div>
      {children}
    </div>
  );
};
