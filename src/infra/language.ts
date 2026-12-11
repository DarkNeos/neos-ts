export const languageLocales = {
  cn: { html: "zh-CN", cards: "zh-CN" },
  en: { html: "en", cards: "en-US" },
  br: { html: "pt-BR", cards: "en-US" },
} as const;

export type Language = keyof typeof languageLocales;

function isSupportedLanguage(value: string): value is Language {
  return Object.hasOwn(languageLocales, value);
}

export function getLanguage(): Language {
  const saved = localStorage.getItem("language");
  return saved && isSupportedLanguage(saved) ? saved : "cn";
}

export function getCardResourceLocale(): string {
  return languageLocales[getLanguage()].cards;
}
