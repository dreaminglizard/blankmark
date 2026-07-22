import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_PREFERENCES,
  HIGHLIGHT_COLOR_PRESETS,
  normalizeCustomHighlightColors,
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
      schemaVersion: 3,
      language: "ko",
      highlightColor: "#12abef",
      customHighlightColors: [],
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

test("migrates schema 2 settings with no custom presets", () => {
  assert.deepEqual(
    normalizePreferences({
      schemaVersion: 2,
      language: "en",
      highlightColor: "#123456",
    }),
    {
      schemaVersion: 3,
      language: "en",
      highlightColor: "#123456",
      customHighlightColors: [],
    },
  );
});

test("normalizes user presets without duplicates, built-ins or invalid colors", () => {
  assert.deepEqual(
    normalizeCustomHighlightColors([
      "#ABCDEF",
      "#abcdef",
      "invalid",
      "#ffff00",
      "#123456",
      42,
    ]),
    ["#abcdef", "#123456"],
  );
  assert.deepEqual(
    normalizePreferences({
      customHighlightColors: ["#ABCDEF", "#abcdef", "#123456"],
    }).customHighlightColors,
    ["#abcdef", "#123456"],
  );
});

test("ships unique valid presets and includes the default highlighter color", () => {
  const colors = HIGHLIGHT_COLOR_PRESETS.map((preset) => preset.color);
  assert.equal(new Set(colors).size, colors.length);
  assert.ok(colors.every((color) => /^#[0-9a-f]{6}$/.test(color)));
  assert.ok(colors.some(
    (color) => color === DEFAULT_PREFERENCES.highlightColor,
  ));
});
