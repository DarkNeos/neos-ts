import {
  CheckOutlined,
  CloudOutlined,
  DownOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import { App, Button, ConfigProvider, Select } from "antd";
import { type CSSProperties, useId } from "react";
import { useTranslation } from "react-i18next";
import { useSnapshot } from "valtio";

import { deckLibraryStore } from "@/stores/deckLibraryStore";

import styles from "./DeckLibraryPicker.module.scss";
import { lobbyTheme } from "./lobbyTheme";

export const DeckLibraryPicker = ({
  title,
  testId,
  disabled,
  style,
  onSelected,
}: {
  title: string;
  testId: string;
  disabled?: boolean;
  style?: CSSProperties;
  onSelected?: () => void;
}) => {
  const snap = useSnapshot(deckLibraryStore);
  const { message } = App.useApp();
  const { t } = useTranslation("DeckSelect");
  const inputId = useId();
  const value = snap.selectedEntry?.id ?? (snap.selectedId || undefined);
  return (
    <ConfigProvider theme={lobbyTheme}>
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
          suffixIcon={<DownOutlined />}
          options={(["cloud", "local"] as const)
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
            .filter((group) => group.options.length)}
          optionRender={(option) => (
            <span className={styles.option}>
              <span>{option.label}</span>
              {option.value === value && <CheckOutlined aria-hidden />}
            </span>
          )}
          onChange={async (id) => {
            try {
              const deck = await deckLibraryStore.select(String(id));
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
                    <CloudOutlined />{" "}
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
    </ConfigProvider>
  );
};
