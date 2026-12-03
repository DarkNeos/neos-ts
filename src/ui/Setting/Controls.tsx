import type { CSSProperties, ReactNode } from "react";

import styles from "./index.module.scss";

interface ToggleProps {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  icon?: ReactNode;
  testId?: string;
}

export const Toggle = ({
  label,
  checked,
  onChange,
  icon,
  testId,
}: ToggleProps) => (
  <label className={styles.toggle}>
    {icon && (
      <span className={styles.controlIcon} aria-hidden="true">
        {icon}
      </span>
    )}
    <span>{label}</span>
    <input
      type="checkbox"
      checked={checked}
      data-testid={testId}
      onChange={(event) => onChange(event.target.checked)}
    />
  </label>
);

interface LevelProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  muted?: boolean;
}

export const Level = ({
  label,
  value,
  onChange,
  disabled,
  muted,
}: LevelProps) => (
  <div className={styles.level} data-muted={muted || disabled || undefined}>
    <div className={styles.levelLabel}>
      <span>{label}</span>
      <output>{Math.round(value * 100)}%</output>
    </div>
    <input
      type="range"
      aria-label={label}
      aria-valuenow={value}
      aria-valuetext={Math.round(value * 100) + "%"}
      min={0}
      max={1}
      step={0.01}
      value={value}
      disabled={disabled}
      style={{ "--fill": value * 100 + "%" } as CSSProperties}
      onChange={(event) => onChange(event.target.valueAsNumber)}
    />
  </div>
);
