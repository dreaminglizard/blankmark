export type MarkerKind = "markdown" | "html-mark" | "bbox" | "magic-pen";

export type MaskKind =
  | "frontmatter"
  | "fenced-code"
  | "inline-code"
  | "html-comment"
  | "html-tag";

export type ScanDiagnosticCode =
  | "unclosed-markdown"
  | "unclosed-html-marker"
  | "unexpected-html-marker-close"
  | "unclosed-bbox";

export interface OffsetRange {
  from: number;
  to: number;
}

export interface MaskRange extends OffsetRange {
  kind: MaskKind;
}

export interface MathSpan extends OffsetRange {
  contentFrom: number;
  contentTo: number;
  delimiter: "$" | "$$" | "\\(" | "\\[";
}

export interface MarkerRange extends OffsetRange {
  kind: MarkerKind;
  openFrom: number;
  openTo: number;
  contentFrom: number;
  contentTo: number;
  closeFrom: number;
  closeTo: number;
}

export interface ScanDiagnostic extends OffsetRange {
  code: ScanDiagnosticCode;
}

export interface ScanResult {
  markers: MarkerRange[];
  masks: MaskRange[];
  htmlTags: OffsetRange[];
  mathSpans: MathSpan[];
  diagnostics: ScanDiagnostic[];
}
