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
  assert.equal(ko.buttonLabel, "빈칸 모드");
  assert.equal(ko.stateOn, "켬");
  assert.equal(ko.stateOff, "끔");
  assert.equal(en.buttonLabel, "Blank mode");
  assert.equal(en.stateOn, "On");
  assert.equal(en.stateOff, "Off");
  assert.ok(transformErrorMessage("ko", "protected-context").includes("코드"));
  assert.ok(transformErrorMessage("en", "protected-context").includes("code"));
});
