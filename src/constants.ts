import {
  DEFAULT_MARKER_COLOR,
  normalizeMarkerColor,
} from "../packages/core/src/config";

export const PLUGIN_ID = "blankmark";
export const LEAF_HOST_CLASS = "blankmark-leaf-host";
export const ACTIVE_LEAF_CLASS = "blankmark-active-leaf";
export const BLANKS_ON_CLASS = "blankmark-blanks-on";
export const ANSWER_CLASS = "blankmark-answer";
export const STATE_POLL_MS = 2_000;

export type LanguageMode = "auto" | "ko" | "en";
export type Locale = "ko" | "en";

export const HIGHLIGHT_COLOR_PRESETS = [
  { id: "yellow", color: "#ffff00" },
  { id: "orange", color: "#ff922b" },
  { id: "red", color: "#fa5252" },
  { id: "pink", color: DEFAULT_MARKER_COLOR },
  { id: "green", color: "#40c057" },
  { id: "blue", color: "#228be6" },
  { id: "purple", color: "#7950f2" },
] as const;

export type HighlightColorPresetId =
  (typeof HIGHLIGHT_COLOR_PRESETS)[number]["id"];

const BUILT_IN_HIGHLIGHT_COLORS = new Set<string>(
  HIGHLIGHT_COLOR_PRESETS.map((preset) => preset.color),
);

export function normalizeCustomHighlightColors(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set(BUILT_IN_HIGHLIGHT_COLORS);
  const colors: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const color = item.trim().toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(color) || seen.has(color)) continue;
    seen.add(color);
    colors.push(color);
  }
  return colors;
}

export interface BlankmarkPreferences {
  schemaVersion: 3;
  language: LanguageMode;
  highlightColor: string;
  customHighlightColors: string[];
}

export const DEFAULT_PREFERENCES: BlankmarkPreferences = {
  schemaVersion: 3,
  language: "auto",
  highlightColor: DEFAULT_MARKER_COLOR,
  customHighlightColors: [],
};

interface StoredPreferences {
  language?: unknown;
  highlightColor?: unknown;
  mathMarkerColor?: unknown;
  customHighlightColors?: unknown;
}

export function normalizePreferences(value: unknown): BlankmarkPreferences {
  const saved = value && typeof value === "object"
    ? value as StoredPreferences
    : {};
  const language = saved.language;
  return {
    schemaVersion: 3,
    language:
      language === "ko" || language === "en" || language === "auto"
        ? language
        : DEFAULT_PREFERENCES.language,
    highlightColor: normalizeMarkerColor(
      saved.highlightColor ?? saved.mathMarkerColor,
    ),
    customHighlightColors: normalizeCustomHighlightColors(
      saved.customHighlightColors,
    ),
  };
}

export const COMMAND_IDS = [
  "toggle-blank-mode",
  "mark-smart",
  "mark-markdown",
  "mark-html",
  "mark-math",
  "remove-marker",
] as const;

export type CommandId = (typeof COMMAND_IDS)[number];
