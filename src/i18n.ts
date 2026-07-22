import { getLanguage } from "obsidian";
import type { LanguageMode, Locale } from "./constants";
import { resolveLocaleFromLanguage } from "./messages";

export { dictionary, transformErrorMessage } from "./messages";

export function resolveLocale(mode: LanguageMode): Locale {
  return resolveLocaleFromLanguage(mode, getLanguage());
}
