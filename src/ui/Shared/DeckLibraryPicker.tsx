import { CloudOutlined, DownOutlined, ReloadOutlined } from "@ant-design/icons";
import { type CSSProperties, useId } from "react";
import { useTranslation } from "react-i18next";
import { useSnapshot } from "valtio";

import { deckLibraryStore } from "@/stores/deckLibraryStore";
import { Button, Select, useFeedback } from "@/ui/controls";

import styles from "./DeckLibraryPicker.module.scss";

const GUEST_CLOUD = "guest-cloud";

export const DeckLibraryPicker = ({
  title,
  testId,
  disabled,
  style,
  onSelected,
  onGuestCloud,
}: {
  title: string;
  testId: string;
  disabled?: boolean;
  style?: CSSProperties;
  onSelected?: () => void;
  onGuestCloud?: () => void;
}) => {
  const snap = useSnapshot(deckLibraryStore);
  const { message } = useFeedback();
  const { t } = useTranslation("DeckSelect");
  const inputId = useId();
  // Keep the picker controlled even when the cloud action is its only option.
  const value = snap.selectedEntry?.id ?? (snap.selectedId || null);
  return (
    <div className={styles.field}>
      <label htmlFor={inputId}>{title}</label>
      <Select
        id={inputId}
        className={styles.input}
        popupClassName={styles.menu}
        data-testid={testId}
        aria-label={title}
        showSearch
        optionFilterProp="label"
        style={style}
        popupMatchSelectWidth={286}
        placement="bottomRight"
        value={value}
        disabled={disabled}
        loading={snap.loading || snap.restoring || !!snap.selectingId}
        placeholder={t("Choose")}
        suffixIcon={<DownOutlined aria-hidden />}
        options={[
          ...(["cloud", "local"] as const)
            .map((source) => ({
              label: t(source === "cloud" ? "CloudGroup" : "LocalGroup"),
              options: snap.entries
                .filter((entry) => entry.source === source)
                .map((entry) => ({
                  value: entry.id,
                  label: `${snap.pinned.includes(entry.id) ? "★ " : ""}${
                    entry.deckName
                  }`,
                })),
            }))
            .filter((group) => group.options.length),
          ...(onGuestCloud && snap.accountId === undefined
            ? [{ value: GUEST_CLOUD, label: t("CloudGroup") }]
            : []),
        ]}
        onChange={async (id) => {
          if (id === GUEST_CLOUD) return onGuestCloud?.();
          try {
            const deck = await deckLibraryStore.select(String(id), "play");
            if (deck) onSelected?.();
          } catch (error) {
            message.error(
              error instanceof Error ? error.message : t("LoadFailed"),
            );
          }
        }}
        dropdownRender={(menu) => (
          <>
            {menu}
            {snap.accountId !== undefined && (
              <div className={styles.footer}>
                <small>
                  <CloudOutlined aria-hidden />{" "}
                  {snap.error
                    ? t("Cached", { error: snap.error })
                    : t("CloudHint")}
                </small>
                <Button
                  type="text"
                  size="small"
                  icon={<ReloadOutlined />}
                  aria-label={t("RefreshCloud")}
                  loading={snap.loading}
                  onClick={() => void deckLibraryStore.refresh()}
                >
                  {t("Refresh")}
                </Button>
              </div>
            )}
          </>
        )}
      />
    </div>
  );
};
