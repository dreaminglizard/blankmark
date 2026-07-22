import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const styles = readFileSync(new URL("../styles.css", import.meta.url), "utf8");

test("Live Preview has a leaf-scoped MathJax bbox fallback", () => {
  assert.match(styles, /\.blankmark-blanks-on[\s\S]*mjx-container\s+\[style\*="background"\]/);
  assert.match(styles, /background-color:\s*transparent\s*!important/);
});

test("active-line reveal excludes bbox markers", () => {
  assert.match(
    styles,
    /\.cm-activeLine\s+\.blankmark-answer:not\(\.blankmark-marker-bbox\)/,
  );
});

test("one highlighter color overrides every supported marker", () => {
  assert.match(styles, /--blankmark-highlight-bg:\s*var\(--blankmark-marker-color\)/);
  assert.match(
    styles,
    /:is\(\.blankmark-answer, mark, \.magic-pen, \.cm-highlight\)[\s\S]*background-color:\s*var\(--blankmark-marker-color\)\s*!important/,
  );
  assert.match(
    styles,
    /mjx-container\[style\*="background"\][\s\S]*background-color:\s*var\(--blankmark-marker-color\)\s*!important/,
  );
});

test("toggle keeps a compact fixed width without stretching its label gap", () => {
  const toggleRules = [
    ...styles.matchAll(/(?:^|\n)\.blankmark-toggle-button\s*\{([\s\S]*?)\}/g),
  ];
  const toggleRule = toggleRules.at(-1)?.[1] ?? "";
  assert.match(toggleRule, /display:\s*inline-flex/);
  assert.match(toggleRule, /width:\s*6\.6rem/);
  assert.doesNotMatch(toggleRule, /grid-template-columns/);
});

test("preset swatches have selected, focus and touch-target styling", () => {
  assert.match(styles, /\.blankmark-highlight-control\s*\{[\s\S]*flex-direction:\s*column/);
  assert.match(styles, /button\.blankmark-color-action\s*\{[\s\S]*min-width:\s*2\.5rem/);
  assert.match(styles, /button\.blankmark-color-action:focus-visible/);
  assert.match(styles, /button\.blankmark-color-action:disabled/);
  assert.match(styles, /button\.blankmark-color-preset\s*\{[\s\S]*min-width:\s*2\.75rem/);
  assert.match(styles, /button\.blankmark-color-preset\.is-selected/);
  assert.match(styles, /button\.blankmark-color-preset\.is-custom/);
  assert.match(styles, /button\.blankmark-color-preset:focus-visible/);
});
