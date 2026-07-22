import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_PREFERENCES,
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
