import {
  CheckCircleOutlined,
  CloseOutlined,
  ExclamationCircleOutlined,
  InfoCircleOutlined,
} from "@ant-design/icons";
import cx from "classnames";
import {
  createContext,
  type PropsWithChildren,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import i18next from "@/ui/I18N/resources";

import { Button } from "./Fields";
import { Modal, type ModalProps } from "./Panels";

interface AlertProps {
  type: "info" | "error" | "warning";
  message: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  closable?: boolean;
  afterClose?: () => void;
}
export function Alert({
  type,
  message,
  description,
  action,
  closable,
  afterClose,
}: AlertProps) {
  const Icon = type === "info" ? InfoCircleOutlined : ExclamationCircleOutlined;
  return (
    <div className={cx("neos-alert", "neos-alert-" + type)} role="alert">
      <Icon className="neos-alert-icon" aria-hidden />
      <div>
        <div className="neos-alert-message">{message}</div>
        {description}
      </div>
      {action && <div className="neos-alert-action">{action}</div>}
      {closable && (
        <Button
          aria-label={i18next.t("Controls:Close")}
          type="text"
          icon={<CloseOutlined />}
          onClick={afterClose}
        />
      )}
    </div>
  );
}

interface Notice {
  id: number;
  type: "info" | "error" | "success" | "chat";
  message: ReactNode;
  className?: string;
  description?: ReactNode;
}

function NoticeItem({
  notice,
  remove,
}: {
  notice: Notice;
  remove: (id: number) => void;
}) {
  const { id, type, message, description, className } = notice;
  useEffect(() => {
    const timeout = setTimeout(() => remove(id), type === "chat" ? 4500 : 3000);
    return () => clearTimeout(timeout);
  }, [id, type, remove]);
  if (type === "chat")
    return (
      <div className="neos-notification-notice-wrapper">
        <div
          role="status"
          className={cx("neos-notification-notice", className)}
        >
          <div className="neos-notification-notice-message">{message}</div>
          <div className="neos-notification-notice-description">
            {description}
          </div>
          <button
            type="button"
            aria-label={i18next.t("Controls:Close")}
            className="neos-notification-notice-close"
            onClick={() => remove(id)}
          >
            <CloseOutlined aria-hidden />
          </button>
        </div>
      </div>
    );
  const Icon = {
    success: CheckCircleOutlined,
    error: ExclamationCircleOutlined,
    info: InfoCircleOutlined,
  }[type];
  return (
    <div
      className="neos-message-notice"
      role={type === "error" ? "alert" : "status"}
    >
      <div
        className={cx("neos-message-notice-content", "neos-message-" + type)}
      >
        <Icon aria-hidden />
        {message}
      </div>
    </div>
  );
}

export function useNotices(maxCount: number) {
  const [list, setList] = useState<Notice[]>([]);
  const counter = useRef(0);
  const api = useMemo(() => {
    const add = (notice: Omit<Notice, "id">) => {
      const item = { ...notice, id: ++counter.current };
      setList((prev) => [...prev, item].slice(-maxCount));
    };
    return {
      info: (message: ReactNode) => add({ type: "info", message }),
      error: (message: ReactNode) => add({ type: "error", message }),
      success: (message: ReactNode) => add({ type: "success", message }),
      open: (notice: Omit<Notice, "id" | "type">) =>
        add({ ...notice, type: "chat" }),
      remove: (id: number) =>
        setList((prev) => prev.filter((item) => item.id !== id)),
      destroy: () => setList([]),
    };
  }, [maxCount]);
  const content = list.length ? (
    <div
      className={list[0].type === "chat" ? "neos-notification" : "neos-message"}
    >
      {list.map((notice) => (
        <NoticeItem key={notice.id} notice={notice} remove={api.remove} />
      ))}
    </div>
  ) : null;
  return [api, content] as const;
}

interface Prompt extends Omit<ModalProps, "onOk"> {
  content: ReactNode;
  onOk?: () => unknown;
}
function Confirmation({
  prompt,
  close,
  info,
}: {
  prompt: Prompt;
  close: () => void;
  info: boolean;
}) {
  const { content, onOk, okText, ...props } = prompt;
  const [pending, setPending] = useState(false);
  const [open, setOpen] = useState(true);
  const accept = async () => {
    if (pending) return;
    setPending(true);
    try {
      await onOk?.();
      setOpen(false);
    } catch {
      // Callers report the specific persistence failure. Keep the choice available for retry.
      setPending(false);
    }
  };
  return (
    <Modal
      className="neos-modal-basic neos-modal-confirm"
      open={open}
      afterClose={close}
      maskClosable={false}
      onCancel={() => {
        if (!pending) setOpen(false);
      }}
      okText={okText}
      confirmLoading={pending}
      onOk={accept}
      {...(info
        ? {
            footer: (
              <Button type="primary" loading={pending} onClick={accept}>
                {okText}
              </Button>
            ),
          }
        : {})}
      {...props}
    >
      {content}
    </Modal>
  );
}

function usePrompts() {
  const [prompts, setPrompts] = useState<
    { id: number; prompt: Prompt; info: boolean; destroy: () => void }[]
  >([]);
  const next = useRef(0);
  const modal = useMemo(() => {
    function open(prompt: Prompt, info: boolean) {
      const id = ++next.current;
      const destroy = () =>
        setPrompts((list) => list.filter((item) => item.id !== id));
      setPrompts((list) => [...list, { id, prompt, info, destroy }]);
      return { destroy };
    }
    return {
      info: (prompt: Prompt) => open(prompt, true),
      confirm: (prompt: Prompt) => open(prompt, false),
    };
  }, []);
  return [
    modal,
    prompts.map(({ id, prompt, info, destroy }) => (
      <Confirmation key={id} prompt={prompt} info={info} close={destroy} />
    )),
  ] as const;
}

interface Feedback {
  message: ReturnType<typeof useNotices>[0];
  modal: ReturnType<typeof usePrompts>[0];
}
const Context = createContext<Feedback | null>(null);
export function useFeedback() {
  const api = useContext(Context);
  if (!api) throw new Error("Missing FeedbackProvider");
  return api;
}
export function FeedbackProvider({ children }: PropsWithChildren) {
  const [message, notices] = useNotices(5);
  const [modal, prompts] = usePrompts();
  const api = useMemo(() => ({ message, modal }), [message, modal]);
  return (
    <Context.Provider value={api}>
      <div className="neos-app">{children}</div>
      {createPortal(notices, document.body)}
      {prompts}
    </Context.Provider>
  );
}
