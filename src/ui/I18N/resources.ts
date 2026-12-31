import i18next from "@/infra/i18n";
import type { Language } from "@/infra/language";

/* Import all translation files */
import translationBrazilian from "./Source/Brazilian/translation.json";
import translationChinese from "./Source/Chinese/translation.json";
import translationEnglish from "./Source/English/translation.json";
import japaneseCatalogue from "./Source/Japanese/catalogue.json";
import translationJapanese from "./Source/Japanese/translation.json";
import taiwanCatalogue from "./Source/TraditionalChinese/catalogue.json";
import translationTraditionalChinese from "./Source/TraditionalChinese/translation.json";

const resources = {
  cn: translationChinese,
  tw: { ...translationTraditionalChinese, ...taiwanCatalogue },
  en: translationEnglish,
  br: translationBrazilian,
  ja: { ...translationJapanese, ...japaneseCatalogue },
} satisfies Record<Language, object>;

for (const [language, namespaces] of Object.entries(resources)) {
  for (const [namespace, messages] of Object.entries(namespaces)) {
    i18next.addResourceBundle(language, namespace, messages);
  }
}

export default i18next;
