import {
  CheckOutlined,
  CloseOutlined,
  DownOutlined,
  LoadingOutlined,
} from "@ant-design/icons";
import cx from "classnames";
import RcInput, { type InputProps, type InputRef } from "rc-input";
import RcNumber, { type InputNumberProps } from "rc-input-number";
import RcSelect, { type SelectProps } from "rc-select";
import TextArea from "rc-textarea";
import {
  type ButtonHTMLAttributes,
  forwardRef,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";

import { useI18N } from "@/ui/I18N/I18NContext";

export type { InputNumberProps, InputRef };

type Size = "small" | "middle" | "large";
export interface ButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type"> {
  type?: "primary" | "default" | "text";
  size?: Size;
  htmlType?: ButtonHTMLAttributes<HTMLButtonElement>["type"];
  icon?: ReactNode;
  danger?: boolean;
  loading?: boolean;
  block?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      type = "default",
      size = "middle",
      htmlType = "button",
      className,
      loading,
      disabled,
      icon,
      children,
      block,
      danger,
      ...props
    },
    ref,
  ) {
    return (
      <button
        ref={ref}
        type={htmlType}
        {...props}
        aria-busy={loading || undefined}
        disabled={disabled || loading}
        className={cx(
          "neos-btn",
          "neos-btn-" + type,
          "neos-btn-" + size,
          className,
          {
            "neos-btn-block": block,
            "neos-btn-icon-only": (loading || icon) && children === undefined,
            "neos-btn-loading": loading,
            "neos-btn-danger": danger,
          },
        )}
      >
        {(loading || icon) && (
          <span className="neos-btn-icon" aria-hidden>
            {loading ? <LoadingOutlined /> : icon}
          </span>
        )}
        {children}
      </button>
    );
  },
);

interface FieldProps extends InputProps {
  size?: Size;
  status?: "error" | "warning";
  variant?: "borderless";
}
export const Input = forwardRef<InputRef, FieldProps>(function Input(
  { size, variant, status, className, allowClear, ...props },
  ref,
) {
  return (
    <RcInput
      {...props}
      ref={ref}
      prefixCls="neos-input"
      className={cx(
        className,
        size && "neos-input-" + size,
        variant && "neos-input-flat",
        status && "neos-input-" + status,
      )}
      allowClear={allowClear && { clearIcon: <CloseOutlined /> }}
    />
  );
});

export function ChatInput(props: React.ComponentProps<typeof TextArea>) {
  return (
    <TextArea {...props} prefixCls="neos-input" className="neos-input-flat" />
  );
}

export function InputNumber<T extends number | string>(
  props: InputNumberProps<T>,
) {
  return (
    <RcNumber
      {...props}
      prefixCls="neos-number"
      upHandler="+"
      downHandler="−"
    />
  );
}

export function Checkbox({
  children,
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={cx("neos-checkbox", className)}>
      <input type="checkbox" {...props} />
      <span>{children}</span>
    </label>
  );
}

interface ChoiceProps<T> extends SelectProps<T> {
  size?: Size;
  popupMatchSelectWidth?: number | boolean;
  popupClassName?: string;
}

export function Select<T>({
  size,
  popupMatchSelectWidth,
  popupClassName,
  className,
  loading,
  suffixIcon,
  ...props
}: ChoiceProps<T>) {
  const { language } = useI18N();
  return (
    <RcSelect<T>
      prefixCls="neos-select"
      dropdownAlign={{
        overflow: { adjustX: true, adjustY: true, shiftX: true, shiftY: true },
      }}
      className={cx(className, size && "neos-select-" + size)}
      dropdownClassName={popupClassName}
      dropdownMatchSelectWidth={popupMatchSelectWidth}
      suffixIcon={
        loading ? <LoadingOutlined /> : suffixIcon ?? <DownOutlined />
      }
      loading={loading}
      removeIcon={<CloseOutlined />}
      menuItemSelectedIcon={({ isSelected }) =>
        isSelected ? <CheckOutlined /> : null
      }
      listItemHeight={36}
      listHeight={216}
      virtual={false}
      notFoundContent={<Empty />}
      {...props}
      allowClear={
        props.allowClear && {
          clearIcon: (
            <CloseOutlined
              aria-label={{ cn: "清空", en: "Clear", br: "Limpar" }[language]}
            />
          ),
        }
      }
    />
  );
}

export function Empty() {
  const { language } = useI18N();
  return (
    <p className="neos-empty">
      {{ cn: "暂无数据", en: "No data", br: "Sem dados" }[language]}
    </p>
  );
}
