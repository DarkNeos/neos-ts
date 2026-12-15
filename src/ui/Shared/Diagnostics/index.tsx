import { Component, type PropsWithChildren, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  activeId,
  caseFor,
  hidePage,
  pageError,
  showPage,
} from "@/infra/diagnostics";
import {
  createCase,
  type DiagnosticRoute,
  recentCases,
} from "@/infra/diagnostics/cases";
import { Button, Modal } from "@/ui/controls";
import styles from "@/ui/RouteError.module.scss";

export function CopyCase({ id }: { id: string }) {
  const { t } = useTranslation("Diagnostics");
  const [copied, setCopied] = useState(false);
  return (
    <span>
      <code style={{ userSelect: "all", overflowWrap: "anywhere" }}>{id}</code>{" "}
      <Button
        size="small"
        onClick={() =>
          void navigator.clipboard
            ?.writeText(id)
            .then(() => setCopied(true))
            .catch(() => setCopied(false))
        }
      >
        {t(copied ? "Copied" : "Copy")}
      </Button>
    </span>
  );
}

export function LiveCaseButton({ className }: { className?: string }) {
  const { t } = useTranslation("Diagnostics");
  const id = activeId();
  const [open, setOpen] = useState(false);
  if (!id) return null;
  return (
    <>
      <Button className={className} type="text" onClick={() => setOpen(true)}>
        {t("Case")}
      </Button>
      <Modal
        title={t("Case")}
        open={open}
        footer={null}
        onCancel={() => setOpen(false)}
      >
        <CopyCase id={id} />
      </Modal>
    </>
  );
}
export function RecentDiagnostics({
  open,
  close,
}: {
  open: boolean;
  close: () => void;
}) {
  const { t } = useTranslation("Diagnostics");
  const cases = open ? recentCases() : [];
  return (
    <Modal title={t("Recent")} open={open} footer={null} onCancel={close}>
      {cases.length ? (
        <ul>
          {cases.map((item) => (
            <li key={item.id}>
              <time>{new Date(item.time).toLocaleString()}</time>
              {" · "}
              {t(item.route)}
              <br />
              <CopyCase id={item.id} />
            </li>
          ))}
        </ul>
      ) : (
        <p>{t("Empty")}</p>
      )}
    </Modal>
  );
}

export function DiagnosticErrorPage({
  id,
  home,
}: {
  id: string;
  home: boolean;
}) {
  const { t } = useTranslation("Diagnostics");
  useEffect(() => {
    if (home) return;
    const timer = setTimeout(() => location.replace("/"), 4000);
    return () => clearTimeout(timer);
  }, [home]);
  return (
    <main role="alert" className={styles.error}>
      <h1>{t("Failed")}</h1>
      <p>{t(home ? "RetryHelp" : "Redirect")}</p>
      <CopyCase id={id} />
      <a href="/">{t(home ? "Reload" : "Return")}</a>
    </main>
  );
}

type PageProps = PropsWithChildren<{
  route: DiagnosticRoute;
  locationKey: string;
}>;

export class PageDiagnostics extends Component<PageProps, { failed: boolean }> {
  private record = createCase();
  private failedCase?: ReturnType<typeof createCase>;
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidMount() {
    showPage(this.record, this.props.route);
  }
  componentDidUpdate(previous: PageProps, previousState: { failed: boolean }) {
    if (
      previousState.failed &&
      this.state.failed &&
      previous.locationKey !== this.props.locationKey
    ) {
      this.failedCase = undefined;
      this.record = createCase();
      showPage(this.record, this.props.route);
      this.setState({ failed: false });
    }
  }
  componentWillUnmount() {
    hidePage(this.record);
  }
  componentDidCatch(error: Error) {
    const { route } = this.props;
    pageError(this.failedCase ?? this.record, route, "render_error", error);
  }
  render() {
    const { route } = this.props;
    if (!this.state.failed) return this.props.children;
    this.failedCase ??= caseFor(route, this.record);
    return (
      <DiagnosticErrorPage id={this.failedCase.id} home={route === "home"} />
    );
  }
}
