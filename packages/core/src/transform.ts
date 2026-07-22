import { DEFAULT_MARKER_COLOR, normalizeMarkerColor } from "./config";
import {
  containingMathSpan,
  positionInRanges,
  scanMarkers,
  smallestEnclosingMarker,
} from "./scanner";
import type { MarkerKind, OffsetRange } from "./types";

export type TransformCommand = "smart" | "markdown" | "html" | "bbox" | "remove";

export type TransformErrorCode =
  | "no-selection"
  | "duplicate-selection"
  | "overlapping-selection"
  | "no-marker"
  | "different-marker-kind"
  | "partial-marker-selection"
  | "protected-context"
  | "html-boundary"
  | "multiline-text"
  | "math-marker-required"
  | "markdown-multiline"
  | "html-multiline"
  | "bbox-multiline";

export interface TransformOptions {
  markerColor: string;
}

export interface OffsetSelection {
  anchor: number;
  head: number;
}

export interface OffsetChange {
  from: number;
  to: number;
  insert: string;
}

export interface TransformSuccess {
  ok: true;
  changes: OffsetChange[];
  selections: OffsetSelection[];
  output: string;
}

export interface TransformFailure {
  ok: false;
  code: TransformErrorCode;
}

export type TransformResult = TransformSuccess | TransformFailure;

interface PlannedChange extends OffsetChange {
  sourceSelection: OffsetSelection;
  selectionStartInInsert: number;
  selectionEndInInsert: number;
}

function normalized(selection: OffsetSelection): { from: number; to: number } {
  return {
    from: Math.min(selection.anchor, selection.head),
    to: Math.max(selection.anchor, selection.head),
  };
}

function trimSmartLineSelection(
  text: string,
  selection: OffsetSelection,
): { from: number; to: number; selection: OffsetSelection } {
  const bounds = normalized(selection);
  if (bounds.from === bounds.to) return { ...bounds, selection };
  const selected = text.slice(bounds.from, bounds.to);
  const lineEnding = selected.match(/(?:\r\n|\n|\r)$/)?.[0] ?? "";
  if (!lineEnding) return { ...bounds, selection };
  const to = bounds.to - lineEnding.length;
  if (to <= bounds.from) return { ...bounds, selection };
  const forward = selection.anchor <= selection.head;
  return {
    from: bounds.from,
    to,
    selection: forward
      ? { anchor: bounds.from, head: to }
      : { anchor: to, head: bounds.from },
  };
}

function isSingleLine(text: string): boolean {
  return !/[\r\n]/.test(text);
}

function tagIntersectionIsBalanced(
  tags: OffsetRange[],
  from: number,
  to: number,
): boolean {
  return tags.every(
    (tag) => tag.to <= from || tag.from >= to || (tag.from >= from && tag.to <= to),
  );
}

function kindForCommand(command: TransformCommand): MarkerKind | null {
  if (command === "markdown") return "markdown";
  if (command === "html") return "html-mark";
  if (command === "bbox") return "bbox";
  return null;
}

function wrapperFor(
  command: Exclude<TransformCommand, "smart" | "remove">,
  content: string,
  markerColor: string,
): { insert: string; prefixLength: number } {
  if (command === "markdown") {
    return { insert: `==${content}==`, prefixLength: 2 };
  }
  if (command === "html") {
    const prefix = "<mark>";
    return { insert: `${prefix}${content}</mark>`, prefixLength: prefix.length };
  }
  const prefix = `\\bbox[${markerColor}]{`;
  return { insert: `${prefix}${content}}`, prefixLength: prefix.length };
}

function planUnwrap(
  text: string,
  marker: NonNullable<ReturnType<typeof smallestEnclosingMarker>>,
  selection: OffsetSelection,
): PlannedChange {
  const content = text.slice(marker.contentFrom, marker.contentTo);
  const anchor = Math.max(
    0,
    Math.min(content.length, selection.anchor - marker.contentFrom),
  );
  const head = Math.max(
    0,
    Math.min(content.length, selection.head - marker.contentFrom),
  );
  return {
    from: marker.from,
    to: marker.to,
    insert: content,
    sourceSelection: selection,
    selectionStartInInsert: anchor,
    selectionEndInInsert: head,
  };
}

function planWrappedSelection(
  from: number,
  to: number,
  selection: OffsetSelection,
  content: string,
  command: "markdown" | "html" | "bbox",
  markerColor: string,
): PlannedChange {
  const wrapped = wrapperFor(command, content, markerColor);
  const contentStart = wrapped.prefixLength;
  const contentEnd = contentStart + content.length;
  const forward = selection.anchor <= selection.head;
  return {
    from,
    to,
    insert: wrapped.insert,
    sourceSelection: selection,
    selectionStartInInsert: forward ? contentStart : contentEnd,
    selectionEndInInsert: forward ? contentEnd : contentStart,
  };
}

function planEmptyInsertion(
  at: number,
  selection: OffsetSelection,
  command: "markdown" | "html" | "bbox",
  includeMathDelimiters: boolean,
  markerColor: string,
): PlannedChange {
  const wrapped = wrapperFor(command, "", markerColor);
  const insert = includeMathDelimiters ? `$${wrapped.insert}$` : wrapped.insert;
  const caret = wrapped.prefixLength + (includeMathDelimiters ? 1 : 0);
  return {
    from: at,
    to: at,
    insert,
    sourceSelection: selection,
    selectionStartInInsert: caret,
    selectionEndInInsert: caret,
  };
}

function chooseSmartCommand(content: string): "markdown" | "html" {
  if (content.includes("==") || /<[^>]+>/.test(content)) return "html";
  return "markdown";
}

function duplicateOrOverlap(plans: PlannedChange[]): TransformErrorCode | null {
  const ordered = [...plans].sort((a, b) => a.from - b.from || a.to - b.to);
  for (let index = 1; index < ordered.length; index += 1) {
    const previous = ordered[index - 1];
    const current = ordered[index];
    if (previous.from === current.from && previous.to === current.to) {
      return "duplicate-selection";
    }
    if (previous.to > current.from) return "overlapping-selection";
  }
  return null;
}

function applyPlans(text: string, plans: PlannedChange[]): TransformSuccess {
  const ordered = [...plans].sort((a, b) => a.from - b.from || a.to - b.to);
  let output = "";
  let cursor = 0;
  let delta = 0;
  const selections: OffsetSelection[] = [];
  for (const plan of ordered) {
    output += text.slice(cursor, plan.from);
    output += plan.insert;
    const insertStart = plan.from + delta;
    selections.push({
      anchor: insertStart + plan.selectionStartInInsert,
      head: insertStart + plan.selectionEndInInsert,
    });
    delta += plan.insert.length - (plan.to - plan.from);
    cursor = plan.to;
  }
  output += text.slice(cursor);
  return {
    ok: true,
    changes: ordered.map(({ from, to, insert }) => ({ from, to, insert })),
    selections,
    output,
  };
}

export function buildTransform(
  text: string,
  selections: OffsetSelection[],
  command: TransformCommand,
  options: Partial<TransformOptions> = {},
): TransformResult {
  if (selections.length === 0) return { ok: false, code: "no-selection" };
  const markerColor = normalizeMarkerColor(
    options.markerColor ?? DEFAULT_MARKER_COLOR,
  );
  const scan = scanMarkers(text);
  const plans: PlannedChange[] = [];

  for (const sourceSelection of selections) {
    const adjusted =
      command === "smart"
        ? trimSmartLineSelection(text, sourceSelection)
        : { ...normalized(sourceSelection), selection: sourceSelection };
    const { from, to, selection } = adjusted;
    const enclosing = smallestEnclosingMarker(scan.markers, from, to);
    const expectedKind = kindForCommand(command);

    if (command === "remove" || command === "smart" || enclosing?.kind === expectedKind) {
      if (enclosing) {
        plans.push(planUnwrap(text, enclosing, selection));
        continue;
      }
      if (command === "remove") return { ok: false, code: "no-marker" };
    } else if (enclosing) {
      return { ok: false, code: "different-marker-kind" };
    }

    const intersectsExistingMarker =
      to > from &&
      scan.markers.some((marker) => marker.from < to && marker.to > from);
    if (intersectsExistingMarker) {
      return { ok: false, code: "partial-marker-selection" };
    }

    const effectiveTo = Math.max(to, from + 1);
    if (
      positionInRanges(scan.masks, from) ||
      (to > from && scan.masks.some((mask) => mask.from < effectiveTo && mask.to > from))
    ) {
      return { ok: false, code: "protected-context" };
    }
    if (!tagIntersectionIsBalanced(scan.htmlTags, from, to)) {
      return { ok: false, code: "html-boundary" };
    }

    const math = containingMathSpan(scan.mathSpans, from, to);
    const exactMath = scan.mathSpans.find((span) => span.from === from && span.to === to);
    const content = text.slice(from, to);

    if (command === "smart") {
      if (exactMath) {
        const inner = text.slice(exactMath.contentFrom, exactMath.contentTo);
        plans.push(
          planWrappedSelection(
            exactMath.contentFrom,
            exactMath.contentTo,
            { anchor: exactMath.contentFrom, head: exactMath.contentTo },
            inner,
            "bbox",
            markerColor,
          ),
        );
      } else if (math) {
        if (from === to) {
          plans.push(planEmptyInsertion(from, selection, "bbox", false, markerColor));
        } else {
          plans.push(
            planWrappedSelection(from, to, selection, content, "bbox", markerColor),
          );
        }
      } else if (from === to) {
        plans.push(planEmptyInsertion(from, selection, "markdown", false, markerColor));
      } else if (!isSingleLine(content)) {
        return { ok: false, code: "multiline-text" };
      } else {
        plans.push(
          planWrappedSelection(
            from,
            to,
            selection,
            content,
            chooseSmartCommand(content),
            markerColor,
          ),
        );
      }
      continue;
    }

    if (command === "markdown") {
      if (math) return { ok: false, code: "math-marker-required" };
      if (from !== to && !isSingleLine(content)) {
        return { ok: false, code: "markdown-multiline" };
      }
      if (from === to) {
        plans.push(planEmptyInsertion(from, selection, "markdown", false, markerColor));
      } else {
        plans.push(
          planWrappedSelection(from, to, selection, content, "markdown", markerColor),
        );
      }
      continue;
    }

    if (command === "html") {
      if (math) return { ok: false, code: "math-marker-required" };
      if (from !== to && !isSingleLine(content)) {
        return { ok: false, code: "html-multiline" };
      }
      if (from === to) {
        plans.push(planEmptyInsertion(from, selection, "html", false, markerColor));
      } else {
        plans.push(planWrappedSelection(from, to, selection, content, "html", markerColor));
      }
      continue;
    }

    if (exactMath) {
      const inner = text.slice(exactMath.contentFrom, exactMath.contentTo);
      plans.push(
        planWrappedSelection(
          exactMath.contentFrom,
          exactMath.contentTo,
          { anchor: exactMath.contentFrom, head: exactMath.contentTo },
          inner,
          "bbox",
          markerColor,
        ),
      );
    } else if (math) {
      if (from === to) {
        plans.push(planEmptyInsertion(from, selection, "bbox", false, markerColor));
      } else {
        plans.push(planWrappedSelection(from, to, selection, content, "bbox", markerColor));
      }
    } else if (from === to) {
      plans.push(planEmptyInsertion(from, selection, "bbox", true, markerColor));
    } else if (!isSingleLine(content)) {
      return { ok: false, code: "bbox-multiline" };
    } else {
      const wrapped = wrapperFor("bbox", content, markerColor);
      plans.push({
        from,
        to,
        insert: `$${wrapped.insert}$`,
        sourceSelection: selection,
        selectionStartInInsert: 1 + wrapped.prefixLength,
        selectionEndInInsert: 1 + wrapped.prefixLength + content.length,
      });
    }
  }

  const overlap = duplicateOrOverlap(plans);
  if (overlap) return { ok: false, code: overlap };
  return applyPlans(text, plans);
}

export function offsetToPosition(
  text: string,
  offset: number,
): { line: number; ch: number } {
  const bounded = Math.max(0, Math.min(text.length, offset));
  let line = 0;
  let lineStart = 0;
  for (let index = 0; index < bounded; index += 1) {
    if (text[index] === "\n") {
      line += 1;
      lineStart = index + 1;
    }
  }
  return { line, ch: bounded - lineStart };
}
