import { Component, type PropsWithChildren, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

import {
  activeId,
  caseFor,
  hidePage,
  pageError,
  showPage,
} from "@/infra/diagnostics";
import { createCase, type DiagnosticRoute } from "@/infra/diagnostics/cases";
import { Button, Modal } from "@/ui/controls";
import { disconnectSession } from "@/ui/Match/util";
import styles from "@/ui/RouteError.module.scss";

import { errorRecovery } from "./recovery";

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

export function DiagnosticErrorPage({
  id,
  route,
}: {
  id: string;
  route: DiagnosticRoute;
}) {
  const { t } = useTranslation("Diagnostics");
  const [recovery] = useState(() => errorRecovery(route, id, activeId()));
  useEffect(() => {
    if (recovery === "lobby" && activeId() === id) disconnectSession();
    if (recovery !== "redirect") return;
    const timer = setTimeout(() => location.replace("/"), 4000);
    return () => clearTimeout(timer);
  }, [id, recovery]);
  if (recovery === "lobby") {
    // The adaptive board transform can shrink a root fallback on phones.
    return createPortal(
      <div className={styles.viewport}>
        <section role="alert" className={styles.error}>
          <h1>{t("FieldFailed")}</h1>
          <p>{t("FieldHelp")}</p>
          <CopyCase id={id} />
          <a href="/match">{t("WaitRoom:ReturnLobby")}</a>
        </section>
      </div>,
      document.body,
    );
  }
  const home = recovery === "reload";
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
    return <DiagnosticErrorPage id={this.failedCase.id} route={route} />;
  }
}
