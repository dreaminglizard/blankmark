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
