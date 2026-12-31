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

export function detectLanguage(
  browser: Pick<Navigator, "languages" | "language">,
): Language {
  let preferences: readonly string[];
  try {
    const { languages } = browser;
    preferences = languages?.length ? languages : [browser.language];
  } catch {
    return "cn";
  }

  for (const tag of preferences) {
    let locale: Intl.Locale;
    try {
      locale = new Intl.Locale(tag);
    } catch {
      // A malformed preference must not hide the next supported language.
      continue;
    }

    switch (locale.language) {
      case "zh":
        return locale.maximize().script === "Hant" ? "tw" : "cn";
      case "ja":
      case "en":
        return locale.language;
      case "pt":
        if (!locale.region || locale.region === "BR") return "br";
    }
  }
  return "cn";
}

// Card images also resolve the language. Parse browser preferences once per page.
let detectedLanguage: Language | undefined;

export function getLanguage(): Language {
  const saved = localStorage.getItem("language");
  if (saved && isSupportedLanguage(saved)) return saved;
  return (detectedLanguage ??= detectLanguage(navigator));
}

export function getCardResourceLocale(): string {
  return languageLocales[getLanguage()].cards;
}

export function getCardImageLocale(): string {
  return languageLocales[getLanguage()].images;
}
