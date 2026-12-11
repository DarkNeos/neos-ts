import React from "react";
import { FlagIcon, type FlagIconCode } from "react-flag-kit";
import { useTranslation } from "react-i18next";

import { type Language } from "@/infra/language";

import { useI18N } from "../I18NContext";
import styles from "./index.module.scss";

const languageOptions: {
  value: Language;
  label: string;
  flag: FlagIconCode;
}[] = [
  { value: "cn", label: "简体中文", flag: "CN" },
  { value: "en", label: "English", flag: "US" },
  { value: "br", label: "Português do Brasil", flag: "BR" },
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
          <span className={styles.art} aria-hidden="true">
            <FlagIcon code={lang.flag} alt="" />
          </span>
          <span className={styles.name}>{lang.label}</span>
        </label>
      ))}
    </fieldset>
  );
};
