import assert from "node:assert/strict";
import test from "node:test";
import {
  dictionary,
  resolveLocaleFromLanguage,
  transformErrorMessage,
} from "../src/messages";

test("automatic language follows Korean and English Obsidian locales", () => {
  assert.equal(resolveLocaleFromLanguage("auto", "ko"), "ko");
  assert.equal(resolveLocaleFromLanguage("auto", "ko-KR"), "ko");
  assert.equal(resolveLocaleFromLanguage("auto", "en"), "en");
  assert.equal(resolveLocaleFromLanguage("auto", "ja"), "en");
});

test("manual language selection overrides the Obsidian locale", () => {
  assert.equal(resolveLocaleFromLanguage("ko", "en-US"), "ko");
  assert.equal(resolveLocaleFromLanguage("en", "ko-KR"), "en");
});

test("Korean and English labels are concise and complete", () => {
  const ko = dictionary("ko");
  const en = dictionary("en");
  assert.equal(ko.buttonLabel, "빈칸");
  assert.equal(ko.stateOn, "ON");
  assert.equal(ko.stateOff, "OFF");
  assert.equal(ko.menuSmart, "스마트 형광펜");
  assert.equal(ko.highlightColorName, "형광펜 색상");
  assert.equal(ko.colorPresetsName, "대표 색상");
  assert.equal(ko.colorPresets.yellow, "노랑");
  assert.equal(en.buttonLabel, "Blank");
  assert.equal(en.stateOn, "ON");
  assert.equal(en.stateOff, "OFF");
  assert.equal(en.menuSmart, "Smart highlighter");
  assert.equal(en.highlightColorName, "Highlighter color");
  assert.equal(en.colorPresetsName, "Color presets");
  assert.equal(en.colorPresets.yellow, "Yellow");
  assert.ok(transformErrorMessage("ko", "protected-context").includes("코드"));
  assert.ok(transformErrorMessage("en", "protected-context").includes("code"));
});
