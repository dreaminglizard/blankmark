import type { TransformErrorCode } from "../packages/core/src/transform";
import type {
  HighlightColorPresetId,
  LanguageMode,
  Locale,
} from "./constants";

const en = {
  languageName: "Language",
  languageDescription: "Choose the language used by Blankmark.",
  languageAuto: "Automatic · 자동",
  languageKorean: "한국어",
  languageEnglish: "English",
  highlightColorName: "Highlighter color",
  highlightColorDescription: "Choose one color for every marker, use a preset, or save your own.",
  colorPresetsName: "Color presets",
  saveColorPreset: "Save current color as a preset",
  removeColorPreset: "Remove selected custom preset",
  customColorPreset: "Custom color",
  colorPresets: {
    yellow: "Yellow",
    orange: "Orange",
    red: "Red",
    pink: "Pink",
    green: "Green",
    blue: "Blue",
    purple: "Purple",
  },
  commandToggle: "Toggle blank mode",
  commandSmart: "Smart highlighter",
  commandMarkdown: "Mark selection with Markdown",
  commandHtml: "Mark selection with HTML",
  commandMath: "Mark selection in math",
  commandRemove: "Remove blank marker",
  markerMenu: "Blank marker menu",
  markerMenuEditingOnly: "Markers can be added in editing mode.",
  menuSmart: "Smart highlighter",
  menuMarkdown: "Markdown ==",
  menuHtml: "HTML mark",
  menuMath: "Math \\bbox",
  menuRemove: "Remove marker",
  buttonLabel: "Blank",
  stateOn: "ON",
  stateOff: "OFF",
  stateSaving: "…",
  ariaTurnOn: "Turn on blank mode",
  ariaTurnOff: "Turn off blank mode",
  ariaSaving: "Saving blank mode",
  stateSaveFailed: "Blank mode could not be saved. The previous state was restored.",
  stateCorrupt: "Blank mode data for this note is invalid. Run Blankmark Doctor to inspect it.",
  transformErrors: {
    "no-selection": "No editor selection or cursor was found.",
    "duplicate-selection": "Multiple cursors point to the same marker.",
    "overlapping-selection": "Overlapping selections cannot be changed together.",
    "no-marker": "There is no blank marker at the selection or cursor.",
    "different-marker-kind": "Remove the existing marker before applying a different format.",
    "partial-marker-selection": "The selection crosses only part of an existing marker.",
    "protected-context": "Blank markers cannot be added inside properties, code, or HTML comments.",
    "html-boundary": "The selection crosses an HTML tag boundary.",
    "multiline-text": "Multiline prose cannot be wrapped as one blank marker.",
    "math-marker-required": "Use a math marker inside math content.",
    "markdown-multiline": "Markdown markers can only wrap a single line.",
    "html-multiline": "HTML mark can only wrap inline content on one line.",
    "bbox-multiline": "Multiline content outside math delimiters cannot be wrapped in \\bbox.",
  } satisfies Record<TransformErrorCode, string>,
} as const;

type Dictionary = {
  [K in Exclude<keyof typeof en, "transformErrors" | "colorPresets">]: string;
} & {
  transformErrors: Record<TransformErrorCode, string>;
  colorPresets: Record<HighlightColorPresetId, string>;
};

const ko: Dictionary = {
  languageName: "언어",
  languageDescription: "Blankmark에서 사용할 언어를 선택합니다.",
  languageAuto: "자동 · Automatic",
  languageKorean: "한국어",
  languageEnglish: "English",
  highlightColorName: "형광펜 색상",
  highlightColorDescription: "모든 빈칸에 쓸 색상을 고르고 대표 색상으로 저장할 수 있습니다.",
  colorPresetsName: "대표 색상",
  saveColorPreset: "현재 색상을 대표 색상으로 저장",
  removeColorPreset: "선택한 사용자 대표 색상 삭제",
  customColorPreset: "사용자 색상",
  colorPresets: {
    yellow: "노랑",
    orange: "주황",
    red: "빨강",
    pink: "핑크",
    green: "초록",
    blue: "파랑",
    purple: "보라",
  },
  commandToggle: "빈칸 모드 전환",
  commandSmart: "스마트 형광펜",
  commandMarkdown: "Markdown으로 빈칸 표시",
  commandHtml: "HTML로 빈칸 표시",
  commandMath: "수식에 빈칸 표시",
  commandRemove: "빈칸 표시 제거",
  markerMenu: "빈칸 표시 메뉴",
  markerMenuEditingOnly: "편집 모드에서 빈칸을 표시할 수 있습니다.",
  menuSmart: "스마트 형광펜",
  menuMarkdown: "Markdown ==",
  menuHtml: "HTML mark",
  menuMath: "수식 \\bbox",
  menuRemove: "표시 제거",
  buttonLabel: "빈칸",
  stateOn: "ON",
  stateOff: "OFF",
  stateSaving: "…",
  ariaTurnOn: "빈칸 모드 켜기",
  ariaTurnOff: "빈칸 모드 끄기",
  ariaSaving: "빈칸 모드 저장 중",
  stateSaveFailed: "빈칸 모드를 저장하지 못해 이전 상태로 되돌렸습니다.",
  stateCorrupt: "이 노트의 빈칸 모드 데이터가 올바르지 않습니다. Blankmark Doctor로 확인하세요.",
  transformErrors: {
    "no-selection": "편집 커서나 선택 영역을 찾지 못했습니다.",
    "duplicate-selection": "여러 커서가 같은 빈칸을 가리키고 있습니다.",
    "overlapping-selection": "서로 겹치는 선택 영역은 한 번에 바꿀 수 없습니다.",
    "no-marker": "선택 영역이나 커서 위치에 제거할 빈칸 표시가 없습니다.",
    "different-marker-kind": "다른 형식을 적용하려면 기존 빈칸 표시를 먼저 제거하세요.",
    "partial-marker-selection": "선택 영역이 기존 빈칸 표시의 일부만 가로지릅니다.",
    "protected-context": "속성, 코드 또는 HTML 주석 안에는 빈칸을 표시할 수 없습니다.",
    "html-boundary": "선택 영역이 HTML 태그 경계를 가로지릅니다.",
    "multiline-text": "여러 줄의 일반 문장은 하나의 빈칸으로 감쌀 수 없습니다.",
    "math-marker-required": "수식 안에서는 수식 빈칸 표시를 사용하세요.",
    "markdown-multiline": "Markdown 빈칸은 한 줄에만 적용할 수 있습니다.",
    "html-multiline": "HTML mark는 한 줄의 인라인 내용에만 적용할 수 있습니다.",
    "bbox-multiline": "수식 구분자 밖의 여러 줄 내용은 \\bbox로 감쌀 수 없습니다.",
  },
};

export type MessageKey = Exclude<keyof Dictionary, "transformErrors">;

export function resolveLocaleFromLanguage(
  mode: LanguageMode,
  obsidianLanguage: string,
): Locale {
  if (mode === "ko" || mode === "en") return mode;
  return obsidianLanguage.toLowerCase().startsWith("ko") ? "ko" : "en";
}

export function dictionary(locale: Locale): Dictionary {
  return locale === "ko" ? ko : en;
}

export function transformErrorMessage(
  locale: Locale,
  code: TransformErrorCode,
): string {
  return dictionary(locale).transformErrors[code];
}
