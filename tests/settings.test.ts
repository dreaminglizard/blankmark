import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const settingsSource = readFileSync(
  new URL("../src/settings.ts", import.meta.url),
  "utf8",
);

test("custom presets live inside the highlighter color setting", () => {
  assert.match(
    settingsSource,
    /const colorSetting = new Setting\(containerEl\)[\s\S]*colorSetting\.controlEl\.createDiv\(\{[\s\S]*cls: "blankmark-color-presets"/,
  );
  assert.match(settingsSource, /new ColorComponent\(actionRow\)/);
  assert.match(settingsSource, /host\.addCustomHighlightColor/);
  assert.match(settingsSource, /host\.removeCustomHighlightColor/);
  assert.doesNotMatch(settingsSource, /colorPresetsDescription/);
});
