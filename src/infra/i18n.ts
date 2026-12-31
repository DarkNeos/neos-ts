import i18next from "i18next";

// Shared with the replay worker and modules run directly by Node.
import translationBrazilian from "../ui/I18N/Source/Brazilian/messages.ts";
import translationChinese from "../ui/I18N/Source/Chinese/messages.ts";
import translationEnglish from "../ui/I18N/Source/English/messages.ts";
import translationJapanese from "../ui/I18N/Source/Japanese/messages.ts";
import translationTraditionalChinese from "../ui/I18N/Source/TraditionalChinese/messages.ts";
import { getLanguage, type Language } from "./language.ts";

const resources = {
  cn: translationChinese,
  tw: translationTraditionalChinese,
  en: translationEnglish,
  br: translationBrazilian,
  ja: translationJapanese,
} satisfies Record<Language, object>;

i18next.init({
  resources,
  // Workers receive the selected language with the replay request.
  lng: typeof window === "undefined" ? "cn" : getLanguage(),
  initImmediate: false,
});

export default i18next;
