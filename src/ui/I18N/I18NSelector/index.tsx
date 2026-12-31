import React from "react";
import { FlagIcon, type FlagIconCode } from "react-flag-kit";
import { useTranslation } from "react-i18next";

import { type Language } from "@/infra/language";

import { useI18N } from "../I18NContext";
import styles from "./index.module.scss";

const languageOptions: {
  value: Language;
  flag: FlagIconCode;
}[] = [
  { value: "cn", flag: "CN" },
  { value: "tw", flag: "TW" },
  { value: "en", flag: "US" },
  { value: "br", flag: "BR" },
  { value: "ja", flag: "JP" },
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
            // Selecting the automatic choice again does not fire a change event.
            onClick={
              language === lang.value
                ? () => changeLanguage(lang.value)
                : undefined
            }
            // Chrome also skips click for Space on a checked radio.
            onKeyDown={(event) => {
              if (event.key !== " " || !event.currentTarget.checked) return;
              event.preventDefault();
              if (!event.repeat) event.currentTarget.click();
            }}
          />
          <span className={styles.art} aria-hidden="true">
            <FlagIcon code={lang.flag} alt="" />
          </span>
          <span className={styles.name}>
            {t("LanguageName", { lng: lang.value })}
          </span>
        </label>
      ))}
    </fieldset>
  );
};
