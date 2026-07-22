import { PluginSettingTab, Setting } from "obsidian";
import { normalizeMarkerColor } from "../packages/core/src/config";
import type { LanguageMode } from "./constants";
import { dictionary } from "./i18n";
import type BlankmarkPlugin from "./main";

export class BlankmarkSettingsTab extends PluginSettingTab {
  constructor(private host: BlankmarkPlugin) {
    super(host.app, host);
  }

  display(): void {
    const { containerEl } = this;
    const messages = dictionary(this.host.locale);
    containerEl.empty();

    new Setting(containerEl)
      .setName(messages.languageName)
      .setDesc(messages.languageDescription)
      .addDropdown((dropdown) =>
        dropdown
          .addOption("auto", messages.languageAuto)
          .addOption("ko", messages.languageKorean)
          .addOption("en", messages.languageEnglish)
          .setValue(this.host.preferences.language)
          .onChange(async (value) => {
            await this.host.updateLanguage(value as LanguageMode);
            this.display();
          }),
      );

    new Setting(containerEl)
      .setName(messages.highlightColorName)
      .setDesc(messages.highlightColorDescription)
      .addColorPicker((picker) =>
        picker
          .setValue(this.host.preferences.highlightColor)
          .onChange(async (value) => {
            await this.host.updateHighlightColor(normalizeMarkerColor(value));
          }),
      );
  }
}
