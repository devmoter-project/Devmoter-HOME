import assert from "node:assert/strict";
import test from "node:test";
import { isLocale, LOCALES, localizedText } from "@devmoter/contracts";
import { defaultLocale, LOCALE_NAMES, matchLocale, nextLocale, parsePreferences } from "../src/hooks/preferences.ts";
import { messages, translate, type MessageKey } from "../src/i18n/messages.ts";
import { describeSecurityRule, SECURITY_RULE_CATALOG } from "../src/features/security/rule-catalog.ts";

test("HOME supports ja, en, zh-Hans and zh-Hant", () => {
  assert.deepEqual([...LOCALES], ["ja", "en", "zh-Hans", "zh-Hant"]);
  assert.ok(isLocale("zh-Hant"));
  assert.ok(!isLocale("fr"));
  assert.ok(!isLocale(undefined));
});

test("browser languages map to the first supported HOME locale", () => {
  assert.equal(defaultLocale(["zh-TW", "en"]), "zh-Hant");
  assert.equal(defaultLocale(["zh-HK"]), "zh-Hant");
  assert.equal(defaultLocale(["zh-Hant-TW"]), "zh-Hant");
  assert.equal(defaultLocale(["zh-CN"]), "zh-Hans");
  assert.equal(defaultLocale(["zh-SG"]), "zh-Hans");
  assert.equal(defaultLocale(["fr-FR", "ja"]), "ja");
  assert.equal(defaultLocale(["fr-FR", "en-US"]), "en");
  assert.equal(defaultLocale(["fr-FR"]), "en");
  assert.equal(defaultLocale([]), "ja");
  assert.equal(matchLocale("ko-KR"), undefined);
});

test("stored preferences accept any supported locale and ignore unknown ones", () => {
  assert.equal(parsePreferences('{"locale":"zh-Hant"}', "en").locale, "zh-Hant");
  assert.equal(parsePreferences('{"locale":"zh-Hans"}', "en").locale, "zh-Hans");
  assert.equal(parsePreferences('{"locale":"fr"}', "en").locale, "en");
});

test("the language toggle cycles through every locale", () => {
  assert.equal(nextLocale("ja"), "en");
  assert.equal(nextLocale("en"), "zh-Hans");
  assert.equal(nextLocale("zh-Hans"), "zh-Hant");
  assert.equal(nextLocale("zh-Hant"), "ja");
});

test("each locale has a native language name", () => {
  assert.deepEqual(LOCALE_NAMES, { ja: "日本語", en: "English", "zh-Hans": "简体中文", "zh-Hant": "繁體中文" });
});

test("localized text falls back to English when a Chinese variant is missing", () => {
  const text = { ja: "日本語", en: "English" };
  assert.equal(localizedText(text, "ja"), "日本語");
  assert.equal(localizedText(text, "zh-Hans"), "English");
  assert.equal(localizedText(text, "zh-Hant"), "English");
  assert.equal(localizedText({ ...text, "zh-Hant": "繁體" }, "zh-Hant"), "繁體");
});

test("every message dictionary has exactly the same keys", () => {
  const reference = Object.keys(messages.ja).sort();
  for (const locale of LOCALES) {
    assert.deepEqual(Object.keys(messages[locale]).sort(), reference, `keys differ for ${locale}`);
  }
});

test("translate substitutes variables in every locale", () => {
  const key: MessageKey = "overview.modulesValue";
  for (const locale of LOCALES) {
    const text = translate(locale, key, { running: 2, total: 5, libraries: 1 });
    assert.ok(text.includes("2") && text.includes("5"), `${locale} lost variables: ${text}`);
    assert.ok(!text.includes("{running}"), `${locale} left a placeholder: ${text}`);
  }
});

test("security rule catalog is localized for all four locales", () => {
  for (const ruleId of Object.keys(SECURITY_RULE_CATALOG)) {
    for (const locale of LOCALES) {
      const described = describeSecurityRule(ruleId, locale, "unexecuted");
      assert.ok(described.purpose.length > 0 && described.meaning.length > 0 && described.howToCheck.length > 0, `${ruleId}/${locale}`);
    }
  }
  assert.equal(describeSecurityRule("SECRET_AWS_ACCESS_KEY", "zh-Hant", "checked").statusLabel, "已檢查");
  assert.equal(describeSecurityRule("SECRET_AWS_ACCESS_KEY", "zh-Hans", "unexecuted").statusLabel, "未执行");
});
