export const DEFAULT_MARKER_COLOR = "#ff0057";

export function normalizeMarkerColor(value: unknown): string {
  if (typeof value !== "string") return DEFAULT_MARKER_COLOR;
  const normalized = value.trim().toLowerCase();
  return /^#[0-9a-f]{6}$/.test(normalized)
    ? normalized
    : DEFAULT_MARKER_COLOR;
}
