import React from "react";
import { FlagIcon, FlagIconCode } from "react-flag-kit";
import { useTranslation } from "react-i18next";

import { useI18N } from "../I18NContext";
import styles from "./index.module.scss";

const languageOptions: { value: string; label: string; flag: FlagIconCode }[] =
  [
    { value: "cn", label: "简体中文", flag: "CN" as FlagIconCode },
    { value: "en", label: "English", flag: "US" as FlagIconCode },
    { value: "fr", label: "Français", flag: "FR" as FlagIconCode },
    { value: "ja", label: "日本語", flag: "JP" as FlagIconCode },
    { value: "br", label: "Português do Brasil", flag: "BR" as FlagIconCode },
    { value: "pt", label: "Português", flag: "PT" as FlagIconCode },
    { value: "es", label: "Castellano", flag: "ES" as FlagIconCode },
  ];

export const I18NSelector: React.FC = () => {
  const { t } = useTranslation("SystemSettings");
  const { language, changeLanguage } = useI18N();
  return (
    <fieldset className={styles.languages} aria-label={t("LanguageSettings")}>
      {languageOptions.map((lang) => (
        <label key={lang.value}>
          <input
            type="radio"
            name="neos-language"
            checked={language === lang.value}
            onChange={() => changeLanguage(lang.value)}
          />
          <FlagIcon code={lang.flag} size={20} />
          <span>{lang.label}</span>
        </label>
      ))}
    </fieldset>
  );
};
