import { CloseOutlined, RightOutlined } from "@ant-design/icons";
import cx from "classnames";
import Dialog from "rc-dialog";
import RcDrawer from "rc-drawer";
import RcDropdown from "rc-dropdown";
import Menu from "rc-menu";
import RcTooltip from "rc-tooltip";
import React, {
  type ComponentProps,
  type ReactElement,
  type ReactNode,
  useId,
  useRef,
  useState,
} from "react";

import i18next from "@/ui/I18N/resources";

import { Button, type ButtonProps } from "./Fields";

function decorativeIcon(icon: ReactNode) {
  return React.isValidElement<React.AriaAttributes>(icon)
    ? React.cloneElement(icon, { "aria-hidden": true })
    : icon;
}

export interface ModalProps
  extends Omit<ComponentProps<typeof Dialog>, "visible" | "onClose"> {
  open?: boolean;
  centered?: boolean;
  onCancel?: () => void;
  onOk?: () => void;
  okText?: ReactNode;
  cancelText?: ReactNode;
  confirmLoading?: boolean;
  okButtonProps?: ButtonProps;
  cancelButtonProps?: ButtonProps;
}
export function Modal({
  open,
  centered = true,
  onCancel,
  onOk,
  footer,
  okText,
  cancelText,
  confirmLoading,
  okButtonProps,
  cancelButtonProps,
  wrapClassName,
  maskStyle,
  styles,
  classNames,
  className,
  closeIcon = <CloseOutlined />,
  width = 520,
  ...props
}: ModalProps) {
  return (
    <Dialog
      prefixCls="neos-modal"
      className={className ?? "neos-modal-basic"}
      width={width}
      {...props}
      styles={{ ...styles, mask: maskStyle ?? styles?.mask }}
      classNames={{
        ...classNames,
        wrapper: cx(
          classNames?.wrapper,
          wrapClassName,
          centered && "neos-modal-center",
        ),
      }}
      visible={open}
      closable={
        props.closable === false
          ? false
          : {
              closeIcon: decorativeIcon(closeIcon),
              "aria-label": i18next.t("Controls:Close"),
              ...(typeof props.closable === "object" ? props.closable : {}),
            }
      }
      onClose={onCancel}
      footer={
        footer === undefined ? (
          <>
            <Button {...cancelButtonProps} onClick={onCancel}>
              {cancelText ?? i18next.t("Controls:Cancel")}
            </Button>
            <Button
              type="primary"
              {...okButtonProps}
              loading={confirmLoading}
              onClick={onOk}
            >
              {okText ?? i18next.t("Controls:OK")}
            </Button>
          </>
        ) : (
          footer
        )
      }
    />
  );
}

interface DrawerProps extends ComponentProps<typeof RcDrawer> {
  title?: ReactNode;
  closeIcon?: ReactNode;
}
export function Drawer({
  children,
  title,
  onClose,
  closeIcon = <CloseOutlined />,
  ...props
}: DrawerProps) {
  const id = useId();
  return (
    <RcDrawer
      prefixCls="neos-drawer"
      aria-labelledby={id}
      height={378}
      {...props}
      onClose={onClose}
    >
      <header className="neos-drawer-header">
        <div className="neos-drawer-header-title">
          <button
            className="neos-drawer-close"
            type="button"
            aria-label={i18next.t("Controls:Close")}
            onClick={onClose}
          >
            {decorativeIcon(closeIcon)}
          </button>
          <div id={id} className="neos-drawer-title">
            {title}
          </div>
        </div>
      </header>
      <div className="neos-drawer-body">{children}</div>
    </RcDrawer>
  );
}

interface MenuAction {
  key: React.Key;
  label: ReactNode;
  children?: MenuAction[];
  disabled?: boolean;
  danger?: boolean;
  icon?: ReactNode;
  onClick?: () => void;
  [key: `data-${string}`]: unknown;
}
export interface MenuProps {
  items: MenuAction[];
  onClick?: (info: { key: string }) => void;
}
export interface DropdownProps extends ComponentProps<typeof RcDropdown> {
  disabled?: boolean;
  menu: MenuProps;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  title?: string;
}
function actions(items: MenuAction[]): ReactElement[] {
  return items.map(({ key, icon, label, children, danger, ...props }) => {
    const content = (
      <>
        {decorativeIcon(icon)}
        <span>{label}</span>
      </>
    );
    return children ? (
      <Menu.SubMenu key={key} {...props} title={content}>
        {actions(children)}
      </Menu.SubMenu>
    ) : (
      <Menu.Item
        key={key}
        {...props}
        className={danger ? "neos-danger" : undefined}
      >
        {content}
      </Menu.Item>
    );
  });
}
export function Dropdown({
  menu,
  open,
  disabled,
  onOpenChange,
  trigger,
  title,
  children,
  ...props
}: DropdownProps) {
  const [visible, setVisible] = useState(false);
  const dropdown = useRef<{ nativeElement?: HTMLElement }>(null);
  const changeOpen = (next: boolean) => {
    if (open === undefined) setVisible(next);
    onOpenChange?.(next);
  };
  return (
    <RcDropdown
      prefixCls="neos-dropdown"
      align={{
        overflow: { adjustX: true, adjustY: true, shiftX: true, shiftY: true },
      }}
      {...props}
      ref={dropdown}
      visible={!disabled && (open ?? visible)}
      onVisibleChange={changeOpen}
      // Touch devices synthesize a hover before the click, which would close the menu again.
      trigger={
        disabled
          ? []
          : trigger?.includes("click") &&
            !window.matchMedia("(hover: hover)").matches
          ? ["click"]
          : trigger
      }
      alignPoint={trigger?.includes("contextMenu")}
      overlay={
        <Menu
          prefixCls="neos-dropdown-menu"
          selectable={false}
          mode="vertical"
          expandIcon={<RightOutlined aria-hidden />}
          onKeyDownCapture={(event) => {
            if (event.key !== "Enter" || !(event.target instanceof Element))
              return;
            // Tab can focus a row, while arrow navigation can focus its link.
            // Activate the same anchor once before rc-menu treats Enter as an action.
            const link = event.target
              .closest('[role="menuitem"]:not([aria-disabled="true"])')
              ?.querySelector<HTMLAnchorElement>("a[href]");
            if (!link) return;
            event.preventDefault();
            event.stopPropagation();
            dropdown.current?.nativeElement?.focus({ preventScroll: true });
            link.click();
          }}
          onClick={(info) => {
            // Keyboard selection does not bubble a click to the dropdown.
            // Restore focus before a dialog opened by the action takes it.
            changeOpen(false);
            if (info.domEvent.type === "keydown") {
              // Prevent Enter from clicking the newly focused trigger again.
              info.domEvent.preventDefault();
              dropdown.current?.nativeElement?.focus({ preventScroll: true });
            }
            menu.onClick?.(info);
          }}
        >
          {title && <Menu.ItemGroup title={title} />}
          {actions(menu.items)}
        </Menu>
      }
    >
      {children}
    </RcDropdown>
  );
}

export function Tooltip({
  rootClassName,
  title,
  children,
  placement = "top",
}: {
  title?: ReactNode;
  rootClassName?: string;
  children: ReactElement;
  placement?: string;
}) {
  if (!title) return children;
  return (
    <RcTooltip
      prefixCls="neos-tooltip"
      overlayClassName={rootClassName}
      placement={placement}
      overlay={title}
      trigger={["hover", "focus"]}
      mouseEnterDelay={0.35}
    >
      {children}
    </RcTooltip>
  );
}

export function Popover({
  open,
  children,
  content,
}: {
  open: boolean;
  children: ReactNode;
  content: ReactNode;
}) {
  return (
    <RcTooltip
      prefixCls="neos-popover"
      placement="bottomRight"
      visible={open}
      trigger={[]}
      overlay={content}
    >
      {React.Children.only(children) as ReactElement}
    </RcTooltip>
  );
}
