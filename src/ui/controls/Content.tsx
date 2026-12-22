import {
  DoubleLeftOutlined,
  DoubleRightOutlined,
  LeftOutlined,
  LoadingOutlined,
  RightOutlined,
} from "@ant-design/icons";
import cx from "classnames";
import TabList from "rc-tabs";
import {
  Children,
  type HTMLAttributes,
  type ReactNode,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";

export function Space({
  children,
  direction = "horizontal",
  size = 8,
  wrap,
  align,
  style,
  className,
  ...props
}: HTMLAttributes<HTMLDivElement> & {
  direction?: "vertical" | "horizontal";
  size?: number;
  wrap?: boolean;
  align?: string;
}) {
  return (
    <div
      {...props}
      className={cx("neos-space", className, "neos-space-" + direction)}
      style={{
        gap: size,
        flexWrap: wrap ? "wrap" : undefined,
        alignItems: align,
        ...style,
      }}
    >
      {Children.map(children, (child) =>
        child !== null && child !== undefined && child !== false ? (
          <div className="neos-space-item">{child}</div>
        ) : null,
      )}
    </div>
  );
}

export function Avatar({
  src,
  icon,
  children,
  shape = "circle",
  size,
  className,
  style,
  ...props
}: HTMLAttributes<HTMLSpanElement> & {
  src?: string;
  icon?: ReactNode;
  size?: "small" | number;
  shape?: "square" | "circle";
}) {
  const [failed, setFailed] = useState<string>();
  const width = size === "small" ? 24 : size;
  return (
    <span
      {...props}
      className={cx(
        "neos-avatar",
        className,
        shape === "square" && "neos-square",
      )}
      style={{ width, height: width, ...style }}
    >
      {src && src !== failed ? (
        <img alt="" src={src} onError={() => setFailed(src)} />
      ) : (
        icon ?? children
      )}
    </span>
  );
}

export function Spin() {
  const { t } = useTranslation("SystemSettings");
  return (
    <LoadingOutlined
      className="neos-spin"
      role="status"
      aria-label={t("Loading")}
    />
  );
}

export function Divider({ style }: { style?: React.CSSProperties }) {
  return <hr className="neos-divider" style={style} />;
}
export function Tag({
  children,
  color,
}: React.PropsWithChildren<{ color?: string }>) {
  return (
    <span className="neos-tag" data-color={color}>
      {children}
    </span>
  );
}
export interface DescriptionsProps {
  items: {
    key: React.Key;
    label: ReactNode;
    children: ReactNode;
    span?: number;
  }[];
}
export function Descriptions({ items }: DescriptionsProps) {
  return (
    <dl className="neos-data">
      {items.map(({ key, label, children, span = 1 }) => (
        <div key={key} style={{ gridColumn: "span " + span }}>
          <dt>{label}</dt>
          <dd>{children}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Tabs(props: React.ComponentProps<typeof TabList>) {
  const { t } = useTranslation("Controls");
  const more = t("More");
  return (
    <TabList
      prefixCls="neos-tabs"
      more={{ icon: more }}
      locale={{ dropdownAriaLabel: more }}
      {...props}
    />
  );
}

interface PaginationProps {
  className?: string;
  current: number;
  total: number;
  pageSize: number;
  onChange: (page: number) => void;
}

export function Pagination({
  className,
  current,
  total,
  pageSize,
  onChange,
}: PaginationProps) {
  const { t } = useTranslation("Pagination");
  const last = Math.ceil(total / pageSize);
  if (last <= 1) return null;
  const page = Math.max(1, Math.min(current, last));
  // Keep the first and last page in reach, with up to three neighbours between them.
  const start = Math.max(2, Math.min(page - 1, last - 3));
  const end = Math.min(last - 1, start + 2);
  const numbers = Array.from({ length: end - start + 1 }, (_, i) => start + i);
  const renderNumber = (n: number) => (
    <button
      key={n}
      type="button"
      className="neos-pagination-item"
      aria-current={page === n ? "page" : undefined}
      onClick={() => onChange(n)}
    >
      {n}
    </button>
  );
  return (
    <nav className={cx("neos-pagination", className)} aria-label={t("Pages")}>
      <button
        type="button"
        className="neos-pagination-prev"
        disabled={page === 1}
        aria-label={t("Previous")}
        onClick={() => onChange(page - 1)}
      >
        <LeftOutlined aria-hidden />
      </button>
      {renderNumber(1)}
      {start > 2 && (
        <button
          type="button"
          className="neos-pagination-jump-prev"
          aria-label={t("BackThree")}
          onClick={() => onChange(page - 3)}
        >
          <DoubleLeftOutlined aria-hidden />
        </button>
      )}
      {numbers.map(renderNumber)}
      {end < last - 1 && (
        <button
          type="button"
          className="neos-pagination-jump-next"
          aria-label={t("ForwardThree")}
          onClick={() => onChange(page + 3)}
        >
          <DoubleRightOutlined aria-hidden />
        </button>
      )}
      {renderNumber(last)}
      <button
        type="button"
        className="neos-pagination-next"
        disabled={page === last}
        aria-label={t("Next")}
        onClick={() => onChange(page + 1)}
      >
        <RightOutlined aria-hidden />
      </button>
    </nav>
  );
}

export interface UploadProps {
  name: string;
  accept: string;
  multiple?: boolean;
  beforeUpload: (file: File) => void;
}
export function FileDrop({
  name,
  accept,
  multiple,
  beforeUpload,
  className,
  children,
  style,
}: React.PropsWithChildren<UploadProps> & {
  className?: string;
  style?: React.CSSProperties;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [names, setNames] = useState<string[]>([]);
  const read = (files: FileList) => {
    const valid = Array.from(files).filter((file) =>
      accept.split(",").some((ext) => file.name.toLowerCase().endsWith(ext)),
    );
    const selected = multiple ? valid : valid.slice(0, 1);
    if (!selected.length) return;
    selected.forEach((file) => beforeUpload(file));
    setNames((prev) => [
      ...(multiple ? prev : []),
      ...selected.map((file) => file.name),
    ]);
  };
  return (
    <div className={className} style={style}>
      <input
        ref={input}
        type="file"
        hidden
        name={name}
        multiple={multiple}
        accept={accept}
        onChange={(event) => {
          if (event.target.files) read(event.target.files);
          event.target.value = "";
        }}
      />
      <div
        className="neos-upload-drag"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          read(e.dataTransfer.files);
        }}
      >
        <button
          type="button"
          className="neos-upload-btn"
          onClick={() => input.current?.click()}
        >
          {children}
        </button>
      </div>
      <div role="status">
        {names.map((name, index) => (
          <p key={index}>{name}</p>
        ))}
      </div>
    </div>
  );
}
