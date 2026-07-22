import assert from "node:assert/strict";
import test from "node:test";
import { buildTransform } from "../packages/core/src/transform";

function transform(
  source: string,
  anchor: number,
  head: number,
  command: Parameters<typeof buildTransform>[2],
): string {
  const result = buildTransform(source, [{ anchor, head }], command);
  assert.equal(result.ok, true, result.ok ? "" : result.code);
  return result.ok ? result.output : source;
}

test("Smart wraps ordinary text with Markdown highlight", () => {
  assert.equal(transform("answer", 0, 6, "smart"), "==answer==");
});

test("Smart wraps a full sentence while leaving its selected line break outside", () => {
  const source = "문장 전체를 선택합니다.\n다음 문장";
  const lineEnd = source.indexOf("\n") + 1;
  assert.equal(
    transform(source, 0, lineEnd, "smart"),
    "==문장 전체를 선택합니다.==\n다음 문장",
  );
  assert.equal(
    transform(source, lineEnd, 0, "smart"),
    "==문장 전체를 선택합니다.==\n다음 문장",
  );
});

test("Smart inserts an empty pair and places the caret inside", () => {
  const result = buildTransform("before after", [{ anchor: 7, head: 7 }], "smart");
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.output, "before ====after");
  assert.deepEqual(result.selections, [{ anchor: 9, head: 9 }]);
});

test("Smart uses bbox inside inline math", () => {
  const source = "$x+1$";
  assert.equal(
    transform(source, 1, 4, "smart"),
    "$\\bbox[#ff0057]{x+1}$",
  );
});

test("Smart preserves full display delimiters and wraps only the interior", () => {
  const source = "$$\nx+1\n$$";
  assert.equal(
    transform(source, 0, source.length, "smart"),
    "$$\\bbox[#ff0057]{\nx+1\n}$$",
  );
});

test("same command unwraps the enclosing marker", () => {
  const source = "==answer==";
  assert.equal(transform(source, 3, 3, "markdown"), "answer");
  assert.equal(transform(source, 3, 3, "smart"), "answer");
});

test("remove unwraps a legacy magic-pen span", () => {
  const source = '<span class="magic-pen">answer</span>';
  assert.equal(transform(source, source.indexOf("answer") + 2, source.indexOf("answer") + 2, "remove"), "answer");
});

test("HTML command writes a theme-compatible plain mark", () => {
  assert.equal(
    transform("answer", 0, 6, "html"),
    "<mark>answer</mark>",
  );
});

test("Math command accepts a validated custom color", () => {
  const result = buildTransform("$x$", [{ anchor: 1, head: 2 }], "bbox", {
    markerColor: "#123abc",
  });
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.output, "$\\bbox[#123abc]{x}$");
});

test("Math command outside math creates inline delimiters", () => {
  assert.equal(
    transform("x+1", 0, 3, "bbox"),
    "$\\bbox[#ff0057]{x+1}$",
  );
});

test("rejects frontmatter and multiline prose", () => {
  const frontmatter = buildTransform("---\na: value\n---\n", [{ anchor: 5, head: 6 }], "smart");
  assert.equal(frontmatter.ok, false);
  const multiline = buildTransform("a\nb", [{ anchor: 0, head: 3 }], "smart");
  assert.equal(multiline.ok, false);
});

test("rejects overlapping multicursor changes atomically", () => {
  const result = buildTransform(
    "abcdef",
    [
      { anchor: 0, head: 4 },
      { anchor: 2, head: 6 },
    ],
    "markdown",
  );
  assert.equal(result.ok, false);
});

test("rejects a selection that cuts across an existing marker boundary", () => {
  const result = buildTransform(
    "before ==answer== after",
    [{ anchor: 0, head: 12 }],
    "smart",
  );
  assert.equal(result.ok, false);
});

test("uses one combined transform for independent multicursors", () => {
  const result = buildTransform(
    "one two",
    [
      { anchor: 0, head: 3 },
      { anchor: 4, head: 7 },
    ],
    "smart",
  );
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.output, "==one== ==two==");
    assert.equal(result.changes.length, 2);
  }
});
