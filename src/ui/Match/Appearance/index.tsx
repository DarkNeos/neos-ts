import { SearchOutlined } from "@ant-design/icons";
import { Button, Empty, Input } from "antd";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSnapshot } from "valtio";

import {
  appearanceStore,
  sleeveCatalog,
  type SleeveSlot,
  sleeveUrl,
} from "@/stores/appearanceStore";
import { LobbyDialog } from "@/ui/Shared/LobbyDialog";

import styles from "./index.module.scss";

const slots: SleeveSlot[] = ["meMain", "meExtra", "opMain", "opExtra"];

export const Appearance = ({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) => {
  const { t } = useTranslation("Match");
  const selected = useSnapshot(appearanceStore);
  const [slot, setSlot] = useState<SleeveSlot>("meMain");
  const [query, setQuery] = useState("");
  const options = useMemo(
    () =>
      sleeveCatalog.filter((sleeve) =>
        `${sleeve.name} ${sleeve.id}`
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
      ),
    [query],
  );
  return (
    <LobbyDialog
      title={t("SleeveTitle")}
      open={open}
      onCancel={onClose}
      footer={
        <Button type="primary" onClick={onClose}>
          {t("Done")}
        </Button>
      }
      width={870}
      centered
    >
      <p className={styles.intro}>{t("SleeveDescription")}</p>
      <div className={styles.studio}>
        <div className={styles.previews}>
          {slots.map((value) => (
            <button
              type="button"
              key={value}
              onClick={() => setSlot(value)}
              aria-pressed={slot === value}
              data-selected={slot === value}
              data-testid={`sleeve-slot-${value}`}
            >
              <img src={sleeveUrl(selected[value])} alt="" />
              <span>{t("Sleeve_" + value)}</span>
            </button>
          ))}
        </div>
        <div className={styles.browser}>
          <Input
            prefix={<SearchOutlined />}
            aria-label={t("SleeveSearch")}
            placeholder={t("SleeveSearch")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            allowClear
          />
          <p className={styles.count}>
            {t("SleeveCount", { count: options.length })} ·{" "}
            {t("Sleeve_" + slot)}
          </p>
          <div
            className={styles.catalog}
            role="group"
            aria-label={t("SleeveTitle")}
          >
            {!options.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />}
            {options.map((sleeve) => (
              <button
                type="button"
                key={sleeve.id}
                data-testid="sleeve-option"
                data-sleeve-id={sleeve.id}
                aria-pressed={selected[slot] === sleeve.id}
                onClick={() => {
                  appearanceStore[slot] = sleeve.id;
                }}
              >
                <img
                  src={sleeveUrl(sleeve.id)}
                  alt={sleeve.name}
                  loading="lazy"
                />
                <span>{sleeve.name}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </LobbyDialog>
  );
};
