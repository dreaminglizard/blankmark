import assert from "node:assert/strict";
import test from "node:test";
import { scanMarkers } from "../packages/core/src/scanner";

test("recognizes every supported legacy marker", () => {
  const source = [
    "==plain answer==",
    '<mark style="background:#ff0057">html answer</mark>',
    "$\\bbox[#ff00ff]{x^{2}+{y}}$",
    '<span class="foo magic-pen bar">legacy answer</span>',
    "$\\boxed{x+1}$",
  ].join("\n");
  const result = scanMarkers(source);
  assert.deepEqual(
    result.markers.map((marker) => marker.kind),
    ["markdown", "html-mark", "bbox", "magic-pen"],
  );
  assert.equal(
    source.slice(result.markers[2].contentFrom, result.markers[2].contentTo),
    "x^{2}+{y}",
  );
});

test("skips frontmatter, fenced code, inline code and comments", () => {
  const source = [
    "---",
    'sample: "==not a marker=="',
    "---",
    "`==inline==`",
    "```md",
    "==fenced==",
    "```",
    "<!-- ==comment== -->",
    "==real==",
  ].join("\n");
  const result = scanMarkers(source);
  assert.equal(result.markers.length, 1);
  assert.equal(
    source.slice(result.markers[0].contentFrom, result.markers[0].contentTo),
    "real",
  );
});

test("handles nested same-tag HTML without closing magic-pen early", () => {
  const source = '<span class="magic-pen">outer <span>inner</span> tail</span>';
  const [marker] = scanMarkers(source).markers;
  assert.equal(marker.kind, "magic-pen");
  assert.equal(
    source.slice(marker.contentFrom, marker.contentTo),
    "outer <span>inner</span> tail",
  );
});

test("supports block and inline math delimiters", () => {
  const source = [
    "$$",
    "\\bbox[#ff0057]{a+b}",
    "$$",
    "and \\(\\bbox[red]{c+d}\\)",
  ].join("\n");
  const result = scanMarkers(source);
  assert.equal(result.mathSpans.length, 2);
  assert.equal(result.markers.filter((marker) => marker.kind === "bbox").length, 2);
});

test("recognizes legacy bbox with malformed or missing math delimiters", () => {
  const source = [
    "$a^3+b^3 =$$\\bbox[#ff0057]{(a+b)^3-3ab(a+b)}$",
    "plain \\bbox[gold]{x^{2}+{y}} text",
  ].join("\n");
  const result = scanMarkers(source);
  assert.equal(result.markers.filter((marker) => marker.kind === "bbox").length, 2);
});

test("does not parse a spaced less-than comparison as an HTML tag", () => {
  const source = [
    "$m < n$ then $\\bbox[#ff0057]{a^{m-n}}$",
    "$x<y$ then ==smaller==",
    '<mark style="background:#ff0057">answer</mark>',
  ].join("\n");
  assert.deepEqual(
    scanMarkers(source).markers.map((marker) => marker.kind),
    ["bbox", "markdown", "html-mark"],
  );
});

test("does not mistake equality inside math for Markdown highlight", () => {
  const result = scanMarkers("$x==y$ and ==answer==");
  assert.deepEqual(result.markers.map((marker) => marker.kind), ["markdown"]);
});

test("recognizes empty Markdown insertion pair", () => {
  const [marker] = scanMarkers("====").markers;
  assert.equal(marker.kind, "markdown");
  assert.equal(marker.contentFrom, marker.contentTo);
});

test("does not pair unmatched Markdown delimiters across lines", () => {
  const source = "comparison ==\nnext line ==operator==";
  const result = scanMarkers(source);
  assert.equal(result.markers.length, 1);
  assert.equal(
    source.slice(result.markers[0].contentFrom, result.markers[0].contentTo),
    "operator",
  );
});

test("ignores separator runs and literal comparison operators", () => {
  const source = [
    "==============================================================================",
    "종류: == (==같다==), != (==같지 않다==)",
    "조건은 ==% 2 == 0==이다.",
    "형광펜 기호(==)와 == == 예시",
  ].join("\n");
  const result = scanMarkers(source);
  assert.deepEqual(
    result.markers.map((marker) => source.slice(marker.contentFrom, marker.contentTo)),
    ["같다", "같지 않다", "% 2 == 0"],
  );
  assert.equal(result.diagnostics.length, 0);
});

test("accepts punctuation at marker edges and ignores spaced syntax examples", () => {
  const source = [
    "==Could you speak more slowly?==는 표현",
    '질문은 =="각도를 되찾는가"==이다',
    "차원은 ==$MLT^{-2}$==이다",
    "기호(== ==)와 **== ==**는 설명용이다",
  ].join("\n");
  const result = scanMarkers(source);
  assert.deepEqual(
    result.markers.map((marker) => source.slice(marker.contentFrom, marker.contentTo)),
    ["Could you speak more slowly?", '"각도를 되찾는가"', "$MLT^{-2}$"],
  );
  assert.equal(result.diagnostics.length, 0);
});

test("reports malformed marker syntax for vault audits", () => {
  const source = ["before ==unfinished", "<mark>open", "$\\bbox[#fff]{open$"].join("\n");
  const codes = scanMarkers(source).diagnostics.map((diagnostic) => diagnostic.code);
  assert.ok(codes.includes("unclosed-markdown"));
  assert.ok(codes.includes("unclosed-html-marker"));
  assert.ok(codes.includes("unclosed-bbox"));
});
