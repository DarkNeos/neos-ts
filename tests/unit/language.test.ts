import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { formatCardName } from "../../src/api/cardText.ts";
import i18next from "../../src/infra/i18n.ts";
import { type Language, languageLocales } from "../../src/infra/language.ts";

const folders = {
  cn: "Chinese",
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
  for (const language of ["ja", "en", "br"] as const)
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

test("Japanese catalogue labels cover the current sleeves and AI deck IDs", () => {
  const { Sleeve, BotDeck } = read("ui/I18N/Source/Japanese/catalogue.json");
  for (const { id } of read("config/sleeves.json"))
    assert.ok(Sleeve[id]?.trim(), id);
  for (const { deck } of read("config/aiBots.json").bots)
    assert.ok(BotDeck[deck]?.trim(), deck);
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
