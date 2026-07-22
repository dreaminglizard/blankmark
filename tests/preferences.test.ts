import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_PREFERENCES,
  HIGHLIGHT_COLOR_PRESETS,
  normalizePreferences,
} from "../src/constants";

test("migrates the legacy math-only color into the unified highlighter color", () => {
  assert.deepEqual(
    normalizePreferences({
      schemaVersion: 1,
      language: "ko",
      mathMarkerColor: "#12ABEF",
    }),
    {
      schemaVersion: 2,
      language: "ko",
      highlightColor: "#12abef",
    },
  );
});

test("prefers the unified color and safely normalizes invalid settings", () => {
  assert.equal(
    normalizePreferences({
      highlightColor: "#abcdef",
      mathMarkerColor: "#123456",
    }).highlightColor,
    "#abcdef",
  );
  assert.deepEqual(normalizePreferences(null), DEFAULT_PREFERENCES);
});

test("ships unique valid presets and includes the default highlighter color", () => {
  const colors = HIGHLIGHT_COLOR_PRESETS.map((preset) => preset.color);
  assert.equal(new Set(colors).size, colors.length);
  assert.ok(colors.every((color) => /^#[0-9a-f]{6}$/.test(color)));
  assert.ok(colors.some(
    (color) => color === DEFAULT_PREFERENCES.highlightColor,
  ));
});
