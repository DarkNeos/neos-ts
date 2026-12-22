import React, { createContext, useContext, useEffect, useState } from "react";
import { I18nextProvider } from "react-i18next";

import { getLanguage, type Language, languageLocales } from "@/infra/language";
import i18next from "@/ui/I18N/resources";

interface I18NContextType {
  language: Language;
  changeLanguage: (newLanguage: Language) => void;
}

const I18NContext = createContext<I18NContextType | undefined>(undefined);

export const I18NProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [language, setLanguage] = useState(getLanguage);

  const changeLanguage = (newLanguage: Language) => {
    setLanguage(newLanguage);
    localStorage.setItem("language", newLanguage);

    //Force a reload of the page to apply the language change
    window.location.reload();
  };

  useEffect(() => {
    const current = getLanguage();
    localStorage.setItem("language", current);
    document.documentElement.lang = languageLocales[current].html;
  }, []);

  return (
    <I18NContext.Provider value={{ language, changeLanguage }}>
      <I18nextProvider i18n={i18next}>{children}</I18nextProvider>
    </I18NContext.Provider>
  );
};

export const useI18N = (): I18NContextType => {
  const context = useContext(I18NContext);
  if (!context) {
    throw new Error("useI18N must be used within a I18NProvider");
  }
  return context;
};
