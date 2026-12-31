export const languageLocales = {
  cn: { html: "zh-CN", cards: "zh-CN", images: "zh-CN" },
  tw: { html: "zh-TW", cards: "zh-CN", images: "zh-CN" },
  en: { html: "en", cards: "en-US", images: "en-US" },
  ja: { html: "ja", cards: "ja-JP", images: "en-US" },
  br: { html: "pt-BR", cards: "en-US", images: "en-US" },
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

export function getCardImageLocale(): string {
  return languageLocales[getLanguage()].images;
}
