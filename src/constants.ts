import { DEFAULT_MARKER_COLOR } from "../packages/core/src/config";

export const PLUGIN_ID = "blankmark";
export const LEAF_HOST_CLASS = "blankmark-leaf-host";
export const ACTIVE_LEAF_CLASS = "blankmark-active-leaf";
export const BLANKS_ON_CLASS = "blankmark-blanks-on";
export const ANSWER_CLASS = "blankmark-answer";
export const STATE_POLL_MS = 2_000;

export type LanguageMode = "auto" | "ko" | "en";
export type Locale = "ko" | "en";

export interface BlankmarkPreferences {
  schemaVersion: 1;
  language: LanguageMode;
  mathMarkerColor: string;
}

export const DEFAULT_PREFERENCES: BlankmarkPreferences = {
  schemaVersion: 1,
  language: "auto",
  mathMarkerColor: DEFAULT_MARKER_COLOR,
};

export const COMMAND_IDS = [
  "toggle-blank-mode",
  "mark-smart",
  "mark-markdown",
  "mark-html",
  "mark-math",
  "remove-marker",
] as const;

export type CommandId = (typeof COMMAND_IDS)[number];
