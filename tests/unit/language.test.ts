import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { formatCardName } from "../../src/api/cardText.ts";
import i18next from "../../src/infra/i18n.ts";
import {
  detectLanguage,
  type Language,
  languageLocales,
  parseLanguagePreference,
} from "../../src/infra/language.ts";

const folders = {
  cn: "Chinese",
  tw: "TraditionalChinese",
  en: "English",
  br: "Brazilian",
  ja: "Japanese",
} satisfies Record<Language, string>;

function read(path: string) {
  return JSON.parse(
    readFileSync(new URL("../../src/" + path, import.meta.url), "utf8"),
  );
}

function placeholders(language: Language) {
  const labels: Record<string, string[]> = {};
  const catalogue = read(
    "ui/I18N/Source/" + folders[language] + "/translation.json",
  );
  for (const source of [
    catalogue,
    i18next.services.resourceStore.data[language],
  ]) {
    for (const [namespace, messages] of Object.entries(source)) {
      for (const [key, label] of Object.entries(
        messages as Record<string, string>,
      )) {
        const id = namespace + ":" + key;
        assert.ok(label.trim(), language + " empty " + id);
        assert.ok(!(id in labels), language + " duplicate " + id);
        labels[id] = (label.match(/{{[^}]+}}/g) ?? []).sort();
      }
    }
  }
  return labels;
}

test("translations cover the same labels and preserve interpolation and escaping", () => {
  const expected = placeholders("cn");
  for (const language of ["tw", "ja", "en", "br"] as const)
    assert.deepEqual(placeholders(language), expected, language);
});

test("the lobby tour names the settings menu and both tabs in every language", () => {
  for (const folder of Object.values(folders)) {
    const { Header, MatchTour, SystemSettings } = read(
      `ui/I18N/Source/${folder}/translation.json`,
    );
    assert.equal(MatchTour.Settings, Header.SystemSettings, folder);
    assert.ok(
      MatchTour.SettingsViaAvatar.includes(Header.SystemSettings),
      folder,
    );
    assert.ok(
      MatchTour.SettingsHint.includes(SystemSettings.LanguageSettings),
      folder,
    );
    assert.ok(
      MatchTour.SettingsHint.includes(SystemSettings.AudioSettings),
      folder,
    );
  }
});

for (const folder of [folders.ja, folders.tw]) {
  test(folder + " covers the current sleeves and AI deck IDs", () => {
    const { Sleeve, BotDeck, BotName } = read(
      "ui/I18N/Source/" + folder + "/catalogue.json",
    );
    for (const { id } of read("config/sleeves.json"))
      assert.ok(Sleeve[id]?.trim(), id);
    for (const { deck } of read("config/aiBots.json").bots) {
      assert.ok(BotDeck[deck]?.trim(), deck);
      if (folder === folders.tw) assert.ok(BotName[deck]?.trim(), deck);
    }
  });
}

test("Taiwan uses the published Chinese card resources with localized prompts", () => {
  assert.deepEqual(languageLocales.tw, {
    html: "zh-TW",
    cards: "zh-CN",
    images: "zh-CN",
  });
  const system = read("ui/I18N/Source/TraditionalChinese/catalogue.json")[
    "!system"
  ];
  for (const id of [200, 221]) {
    const template = system[id].replace("[%ls]", system[1002]);
    assert.match(
      formatCardName(template, "A$&B", "[%ls]"),
      /^是否在怪獸區發動『A\$&B』的/,
    );
  }
  assert.equal(
    i18next.getFixedT("tw", "ReplayModal")("Simulating", {
      done: 2,
      total: 15,
    }),
    "正在本機模擬決鬥：已完成 2／15 個操作",
  );
});

test("Japanese uses Japanese card text and English release images", () => {
  assert.deepEqual(languageLocales.ja, {
    html: "ja",
    cards: "ja-JP",
    images: "en-US",
  });
  assert.equal(languageLocales.br.cards, "en-US");
  assert.equal(languageLocales.en.images, "en-US");
  assert.equal(languageLocales.cn.cards, "zh-CN");
});

test("Japanese and bracketed selection prompts substitute a literal card name once", () => {
  assert.equal(
    formatCardName("「%ls」の使用する場所を選択してください", "A$&B", "[%ls]"),
    "『A$&B』の使用する場所を選択してください",
  );
  assert.equal(
    formatCardName("请选择[%ls]的放置位置", "青眼白龙", "[%ls]"),
    "请选择『青眼白龙』的放置位置",
  );
  assert.equal(
    i18next.getFixedT("ja", "ReplayModal")("Simulating", {
      done: 2,
      total: 15,
    }),
    "端末でリプレイを処理しています（2/15操作）",
  );
});

test("browser languages match in preference order, including scripts and regions", () => {
  for (const [tag, expected] of [
    ["zh", "cn"],
    ["zh-SG", "cn"],
    ["zh-Hans-TW", "cn"],
    ["zh-hant-CN", "tw"],
    ["zh-TW", "tw"],
    ["zh-HK", "tw"],
    ["zh-MO", "tw"],
    ["EN-gb", "en"],
    ["ja-JP-u-ca-japanese", "ja"],
    ["pt", "br"],
    ["pt-BR", "br"],
  ]) {
    assert.equal(
      detectLanguage({
        languages: ["fr", "bad_tag", tag, "ja"],
        language: "fr",
      }),
      expected,
      tag,
    );
  }
  assert.equal(
    detectLanguage({ languages: ["pt-PT", "ja", "en"], language: "pt-PT" }),
    "ja",
  );
});

test("empty lists use the primary language and unreadable preferences fall back to Chinese", () => {
  assert.equal(detectLanguage({ languages: [], language: "en-US" }), "en");
  assert.equal(
    detectLanguage({ languages: ["fr", "de"], language: "fr" }),
    "cn",
  );
  assert.equal(
    detectLanguage({
      get languages(): never {
        throw new Error("unavailable");
      },
      language: "ja",
    }),
    "cn",
  );
});

test("only explicit Simplified Chinese overrides browser preferences", () => {
  for (const value of [null, "", "cn", "pt", "constructor", "manual:unknown"]) {
    assert.equal(parseLanguagePreference(value), undefined);
  }
  assert.equal(parseLanguagePreference("manual:cn"), "cn");
  for (const value of ["tw", "en", "ja", "br"]) {
    assert.equal(parseLanguagePreference(value), value);
  }
});
