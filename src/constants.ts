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

export interface BlankmarkPreferences {
  schemaVersion: 2;
  language: LanguageMode;
  highlightColor: string;
}

export const DEFAULT_PREFERENCES: BlankmarkPreferences = {
  schemaVersion: 2,
  language: "auto",
  highlightColor: DEFAULT_MARKER_COLOR,
};

interface StoredPreferences {
  language?: unknown;
  highlightColor?: unknown;
  mathMarkerColor?: unknown;
}

export function normalizePreferences(value: unknown): BlankmarkPreferences {
  const saved = value && typeof value === "object"
    ? value as StoredPreferences
    : {};
  const language = saved.language;
  return {
    schemaVersion: 2,
    language:
      language === "ko" || language === "en" || language === "auto"
        ? language
        : DEFAULT_PREFERENCES.language,
    highlightColor: normalizeMarkerColor(
      saved.highlightColor ?? saved.mathMarkerColor,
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
