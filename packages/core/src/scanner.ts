import type {
  MarkerKind,
  MarkerRange,
  MaskRange,
  MathSpan,
  OffsetRange,
  ScanDiagnostic,
  ScanResult,
} from "./types";

interface LineInfo {
  from: number;
  to: number;
  text: string;
}

interface HtmlTagInfo extends OffsetRange {
  closing: boolean;
  selfClosing: boolean;
  name: string;
  classNames: string[];
}

interface HtmlStackEntry {
  tag: HtmlTagInfo;
  markerKind: MarkerKind | null;
}

function isEscaped(text: string, offset: number): boolean {
  let slashes = 0;
  for (let index = offset - 1; index >= 0 && text[index] === "\\"; index -= 1) {
    slashes += 1;
  }
  return slashes % 2 === 1;
}

function lineInfos(text: string): LineInfo[] {
  const lines: LineInfo[] = [];
  let from = 0;
  for (let index = 0; index <= text.length; index += 1) {
    if (index !== text.length && text[index] !== "\n") continue;
    const to = index < text.length ? index + 1 : index;
    const raw = text.slice(from, index).replace(/\r$/, "");
    lines.push({ from, to, text: raw });
    from = to;
  }
  return lines;
}

function findFrontmatter(text: string, lines: LineInfo[]): MaskRange | null {
  if (lines.length === 0) return null;
  const bomLength = text.startsWith("\uFEFF") ? 1 : 0;
  const first = lines[0];
  if (text.slice(first.from + bomLength, first.to).replace(/[\r\n]+$/, "") !== "---") {
    return null;
  }
  for (let index = 1; index < lines.length; index += 1) {
    if (/^(---|\.\.\.)\s*$/.test(lines[index].text)) {
      return { from: 0, to: lines[index].to, kind: "frontmatter" };
    }
  }
  return { from: 0, to: text.length, kind: "frontmatter" };
}

function containsOffset(ranges: OffsetRange[], offset: number): boolean {
  let low = 0;
  let high = ranges.length - 1;
  while (low <= high) {
    const middle = (low + high) >>> 1;
    const range = ranges[middle];
    if (offset < range.from) high = middle - 1;
    else if (offset >= range.to) low = middle + 1;
    else return true;
  }
  return false;
}

export function positionInRanges(ranges: OffsetRange[], offset: number): boolean {
  return containsOffset(ranges, offset);
}

export function rangeIntersects(
  ranges: OffsetRange[],
  from: number,
  to: number,
): boolean {
  const effectiveTo = Math.max(to, from + 1);
  return ranges.some((range) => range.from < effectiveTo && range.to > from);
}

function scanCodeAndComments(text: string): MaskRange[] {
  const lines = lineInfos(text);
  const masks: MaskRange[] = [];
  const frontmatter = findFrontmatter(text, lines);
  if (frontmatter) masks.push(frontmatter);

  let fence:
    | { char: "`" | "~"; length: number; from: number }
    | undefined;
  for (const line of lines) {
    if (frontmatter && line.from < frontmatter.to) continue;
    if (!fence) {
      const open = line.text.match(/^ {0,3}(`{3,}|~{3,})/);
      if (open) {
        fence = {
          char: open[1][0] as "`" | "~",
          length: open[1].length,
          from: line.from,
        };
      }
      continue;
    }
    const closePattern = new RegExp(
      `^ {0,3}${fence.char === "`" ? "`" : "~"}{${fence.length},}\\s*$`,
    );
    if (closePattern.test(line.text)) {
      masks.push({ from: fence.from, to: line.to, kind: "fenced-code" });
      fence = undefined;
    }
  }
  if (fence) masks.push({ from: fence.from, to: text.length, kind: "fenced-code" });

  const blockMasks = [...masks].sort((a, b) => a.from - b.from);
  for (let index = 0; index < text.length; index += 1) {
    if (containsOffset(blockMasks, index)) continue;
    if (text.startsWith("<!--", index)) {
      const end = text.indexOf("-->", index + 4);
      const to = end < 0 ? text.length : end + 3;
      masks.push({ from: index, to, kind: "html-comment" });
      index = to - 1;
      continue;
    }
    if (text[index] !== "`" || isEscaped(text, index)) continue;
    let run = 1;
    while (text[index + run] === "`") run += 1;
    const delimiter = "`".repeat(run);
    const close = text.indexOf(delimiter, index + run);
    if (close >= 0) {
      masks.push({ from: index, to: close + run, kind: "inline-code" });
      index = close + run - 1;
    }
  }
  return masks.sort((a, b) => a.from - b.from || a.to - b.to);
}

function readHtmlTag(text: string, from: number): HtmlTagInfo | null {
  if (text[from] !== "<" || text.startsWith("<!--", from)) return null;
  let quote: "'" | '"' | null = null;
  let to = from + 1;
  for (; to < text.length; to += 1) {
    const char = text[to];
    if (quote) {
      if (char === quote && !isEscaped(text, to)) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === ">") break;
  }
  if (to >= text.length) return null;
  const raw = text.slice(from, to + 1);
  // HTML does not allow whitespace between `<` (or `</`) and the tag name.
  // Rejecting it prevents ordinary prose/math such as `$m < n$` from being
  // misread as one giant HTML tag that masks every marker until the next `>`.
  const match = raw.match(
    /^<(\/)?([A-Za-z][\w:-]*)(?:(\s+[\s\S]*?))?(\/?)\s*>$/,
  );
  if (!match) return null;
  const attributes = match[3] ?? "";
  const classMatch = attributes.match(
    /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i,
  );
  const classNames = (classMatch?.[1] ?? classMatch?.[2] ?? classMatch?.[3] ?? "")
    .split(/\s+/)
    .filter(Boolean);
  return {
    from,
    to: to + 1,
    closing: Boolean(match[1]),
    selfClosing: match[4] === "/" || /^(br|hr|img|input|meta|link)$/i.test(match[2]),
    name: match[2].toLowerCase(),
    classNames,
  };
}

function scanHtmlMarkers(
  text: string,
  masks: MaskRange[],
): {
  markers: MarkerRange[];
  htmlTags: OffsetRange[];
  diagnostics: ScanDiagnostic[];
} {
  const markers: MarkerRange[] = [];
  const htmlTags: OffsetRange[] = [];
  const diagnostics: ScanDiagnostic[] = [];
  const stack: HtmlStackEntry[] = [];
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] !== "<" || containsOffset(masks, index)) continue;
    const tag = readHtmlTag(text, index);
    if (!tag) continue;
    htmlTags.push({ from: tag.from, to: tag.to });
    index = tag.to - 1;

    if (tag.closing) {
      let matchIndex = -1;
      for (let stackIndex = stack.length - 1; stackIndex >= 0; stackIndex -= 1) {
        if (stack[stackIndex].tag.name === tag.name) {
          matchIndex = stackIndex;
          break;
        }
      }
      if (matchIndex < 0) {
        if (tag.name === "mark") {
          diagnostics.push({
            code: "unexpected-html-marker-close",
            from: tag.from,
            to: tag.to,
          });
        }
        continue;
      }
      const closed = stack.splice(matchIndex);
      const opener = closed[0];
      if (opener.markerKind) {
        markers.push({
          kind: opener.markerKind,
          from: opener.tag.from,
          to: tag.to,
          openFrom: opener.tag.from,
          openTo: opener.tag.to,
          contentFrom: opener.tag.to,
          contentTo: tag.from,
          closeFrom: tag.from,
          closeTo: tag.to,
        });
      }
      continue;
    }

    if (tag.selfClosing) continue;
    let markerKind: MarkerKind | null = null;
    if (tag.name === "mark") markerKind = "html-mark";
    else if (tag.classNames.includes("magic-pen")) markerKind = "magic-pen";
    stack.push({ tag, markerKind });
  }
  for (const entry of stack) {
    if (!entry.markerKind) continue;
    diagnostics.push({
      code: "unclosed-html-marker",
      from: entry.tag.from,
      to: entry.tag.to,
    });
  }
  return {
    markers,
    htmlTags: htmlTags.sort((a, b) => a.from - b.from),
    diagnostics,
  };
}

function scanMathSpans(text: string, excluded: OffsetRange[]): MathSpan[] {
  const spans: MathSpan[] = [];
  for (let index = 0; index < text.length; index += 1) {
    if (containsOffset(excluded, index)) continue;

    let opener: "$" | "$$" | "\\(" | "\\[" | null = null;
    let closer = "";
    let openLength = 0;
    if (text.startsWith("$$", index) && !isEscaped(text, index)) {
      opener = "$$";
      closer = "$$";
      openLength = 2;
    } else if (text[index] === "$" && !isEscaped(text, index)) {
      opener = "$";
      closer = "$";
      openLength = 1;
    } else if (text.startsWith("\\(", index) && !isEscaped(text, index)) {
      opener = "\\(";
      closer = "\\)";
      openLength = 2;
    } else if (text.startsWith("\\[", index) && !isEscaped(text, index)) {
      opener = "\\[";
      closer = "\\]";
      openLength = 2;
    }
    if (!opener) continue;

    let close = index + openLength;
    for (; close < text.length; close += 1) {
      if (opener === "$" && text[close] === "\n") break;
      if (
        text.startsWith(closer, close) &&
        !isEscaped(text, close) &&
        !containsOffset(excluded, close)
      ) {
        spans.push({
          from: index,
          to: close + closer.length,
          contentFrom: index + openLength,
          contentTo: close,
          delimiter: opener,
        });
        index = close + closer.length - 1;
        break;
      }
    }
  }
  return spans;
}

function parseBalanced(
  text: string,
  open: number,
  openChar: "[" | "{",
  closeChar: "]" | "}",
  limit: number,
): number | null {
  if (text[open] !== openChar) return null;
  let depth = 1;
  for (let index = open + 1; index < limit; index += 1) {
    if (isEscaped(text, index)) continue;
    if (text[index] === openChar) depth += 1;
    if (text[index] === closeChar) depth -= 1;
    if (depth === 0) return index;
  }
  return null;
}

function scanBboxMarkers(
  text: string,
  excluded: OffsetRange[],
): { markers: MarkerRange[]; diagnostics: ScanDiagnostic[] } {
  const markers: MarkerRange[] = [];
  const diagnostics: ScanDiagnostic[] = [];
  for (let index = 0; index < text.length; index += 1) {
    if (
      containsOffset(excluded, index) ||
      !text.startsWith("\\bbox", index) ||
      isEscaped(text, index)
    ) {
      continue;
    }
    const commandEnd = index + 5;
    if (/[A-Za-z]/.test(text[commandEnd] ?? "")) continue;
    let cursor = commandEnd;
    while (/\s/.test(text[cursor] ?? "")) cursor += 1;
    if (text[cursor] === "[") {
      const optionEnd = parseBalanced(text, cursor, "[", "]", text.length);
      if (optionEnd === null) {
        diagnostics.push({ code: "unclosed-bbox", from: index, to: commandEnd });
        continue;
      }
      if (rangeIntersects(excluded, cursor, optionEnd + 1)) {
        continue;
      }
      cursor = optionEnd + 1;
      while (/\s/.test(text[cursor] ?? "")) cursor += 1;
    }
    if (text[cursor] !== "{") {
      diagnostics.push({ code: "unclosed-bbox", from: index, to: commandEnd });
      continue;
    }
    const close = parseBalanced(text, cursor, "{", "}", text.length);
    if (close === null) {
      diagnostics.push({ code: "unclosed-bbox", from: index, to: cursor + 1 });
      continue;
    }
    if (rangeIntersects(excluded, index, close + 1)) continue;
    markers.push({
      kind: "bbox",
      from: index,
      to: close + 1,
      openFrom: index,
      openTo: cursor + 1,
      contentFrom: cursor + 1,
      contentTo: close,
      closeFrom: close,
      closeTo: close + 1,
    });
    index = close;
  }
  return { markers, diagnostics };
}

function scanMarkdownMarkers(
  text: string,
  excluded: OffsetRange[],
): { markers: MarkerRange[]; diagnostics: ScanDiagnostic[] } {
  const markers: MarkerRange[] = [];
  const diagnostics: ScanDiagnostic[] = [];
  for (const line of lineInfos(text)) {
    let opener: number | null = null;
    const contentTo = line.from + line.text.length;
    for (let index = line.from; index < contentTo - 1; index += 1) {
      const spacedEmpty = text.slice(index, contentTo).match(/^==[ \t]+==/);
      if (
        spacedEmpty &&
        !isEscaped(text, index) &&
        !rangeIntersects(excluded, index, index + spacedEmpty[0].length)
      ) {
        index += spacedEmpty[0].length - 1;
        continue;
      }
      if (
        text.startsWith("====", index) &&
        text[index - 1] !== "=" &&
        text[index + 4] !== "=" &&
        !isEscaped(text, index) &&
        !rangeIntersects(excluded, index, index + 4)
      ) {
        markers.push({
          kind: "markdown",
          from: index,
          to: index + 4,
          openFrom: index,
          openTo: index + 2,
          contentFrom: index + 2,
          contentTo: index + 2,
          closeFrom: index + 2,
          closeTo: index + 4,
        });
        index += 3;
        continue;
      }
      if (
        !text.startsWith("==", index) ||
        isEscaped(text, index) ||
        containsOffset(excluded, index) ||
        text[index - 1] === "=" ||
        text[index + 2] === "="
      ) {
        continue;
      }
      const before = index > line.from ? text[index - 1]! : "\n";
      const after = index + 2 < contentTo ? text[index + 2]! : "\n";
      if (isLiteralDelimiterExample(before, after)) {
        index += 1;
        continue;
      }
      const beforeWhitespace = /\s/u.test(before);
      const afterWhitespace = /\s/u.test(after);
      if (opener === null && isWordLike(before) && isWordLike(after)) {
        index += 1;
        continue;
      }
      const canOpen = !afterWhitespace;
      const canClose = !beforeWhitespace;

      if (opener !== null && canClose) {
        markers.push({
          kind: "markdown",
          from: opener,
          to: index + 2,
          openFrom: opener,
          openTo: opener + 2,
          contentFrom: opener + 2,
          contentTo: index,
          closeFrom: index,
          closeTo: index + 2,
        });
        opener = null;
      } else if (opener === null && canOpen) {
        opener = index;
      }
      index += 1;
    }
    if (opener !== null) {
      diagnostics.push({
        code: "unclosed-markdown",
        from: opener,
        to: opener + 2,
      });
    }
  }
  return { markers, diagnostics };
}

function isWordLike(value: string): boolean {
  return /[\p{L}\p{N}_]/u.test(value);
}

function isLiteralDelimiterExample(before: string, after: string): boolean {
  return (
    (before === "(" && after === ")") ||
    (before === "[" && after === "]") ||
    (before === "{" && after === "}") ||
    (before === "`" && after === "`") ||
    (before === '"' && after === '"') ||
    (before === "'" && after === "'")
  );
}

export function scanMarkers(text: string): ScanResult {
  const masks = scanCodeAndComments(text);
  const html = scanHtmlMarkers(text, masks);
  const mathSpans = scanMathSpans(text, [...masks, ...html.htmlTags].sort((a, b) => a.from - b.from));
  // A few existing notes contain legacy `$$\\bbox{...}$` sequences whose
  // dollar delimiters are malformed but still render in Obsidian/MathJax.
  // Recognize balanced bbox commands outside protected/code/HTML regions so
  // those notes remain compatible without rewriting their Markdown.
  const bbox = scanBboxMarkers(
    text,
    [...masks, ...html.htmlTags].sort((a, b) => a.from - b.from),
  );
  const markdown = scanMarkdownMarkers(
    text,
    [...masks, ...html.htmlTags, ...mathSpans].sort((a, b) => a.from - b.from),
  );
  const markers = [...html.markers, ...bbox.markers, ...markdown.markers].sort(
    (a, b) => a.from - b.from || b.to - a.to,
  );
  const diagnostics = [
    ...html.diagnostics,
    ...bbox.diagnostics,
    ...markdown.diagnostics,
  ].sort((a, b) => a.from - b.from || a.to - b.to);
  return { markers, masks, htmlTags: html.htmlTags, mathSpans, diagnostics };
}

export function smallestEnclosingMarker(
  markers: MarkerRange[],
  from: number,
  to: number,
): MarkerRange | null {
  const candidates = markers.filter(
    (marker) => marker.from <= from && marker.to >= to,
  );
  candidates.sort((a, b) => a.to - a.from - (b.to - b.from));
  return candidates[0] ?? null;
}

export function containingMathSpan(
  spans: MathSpan[],
  from: number,
  to: number,
): MathSpan | null {
  return (
    spans.find((span) => span.contentFrom <= from && span.contentTo >= to) ??
    spans.find((span) => span.from === from && span.to === to) ??
    null
  );
}
