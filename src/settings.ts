import { PluginSettingTab, Setting } from "obsidian";
import { normalizeMarkerColor } from "../packages/core/src/config";
import {
  HIGHLIGHT_COLOR_PRESETS,
  type LanguageMode,
} from "./constants";
import { dictionary } from "./i18n";
import type BlankmarkPlugin from "./main";

export class BlankmarkSettingsTab extends PluginSettingTab {
  constructor(private host: BlankmarkPlugin) {
    super(host.app, host);
  }

  display(): void {
    const { containerEl } = this;
    const messages = dictionary(this.host.locale);
    const presetButtons: Array<{
      button: HTMLButtonElement;
      color: string;
    }> = [];
    let setPickerValue: ((color: string) => void) | null = null;
    const syncPresetSelection = (color: string) => {
      const normalized = normalizeMarkerColor(color);
      for (const preset of presetButtons) {
        const selected = preset.color === normalized;
        preset.button.toggleClass("is-selected", selected);
        preset.button.setAttr("aria-pressed", String(selected));
      }
    };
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
      .addColorPicker((picker) => {
        setPickerValue = (color) => picker.setValue(color);
        picker
          .setValue(this.host.preferences.highlightColor)
          .onChange(async (value) => {
            const color = normalizeMarkerColor(value);
            await this.host.updateHighlightColor(color);
            syncPresetSelection(color);
          });
      });

    const presetSetting = new Setting(containerEl)
      .setName(messages.colorPresetsName)
      .setDesc(messages.colorPresetsDescription);
    const presetGroup = presetSetting.controlEl.createDiv({
      cls: "blankmark-color-presets",
      attr: {
        role: "group",
        "aria-label": messages.colorPresetsName,
      },
    });
    for (const preset of HIGHLIGHT_COLOR_PRESETS) {
      const label = messages.colorPresets[preset.id];
      const button = presetGroup.createEl("button", {
        cls: "blankmark-color-preset",
        attr: {
          type: "button",
          title: `${label} · ${preset.color}`,
          "aria-label": `${label} · ${preset.color}`,
        },
      });
      button.style.setProperty("--blankmark-preset-color", preset.color);
      button.addEventListener("click", async () => {
        await this.host.updateHighlightColor(preset.color);
        setPickerValue?.(preset.color);
        syncPresetSelection(preset.color);
      });
      presetButtons.push({ button, color: preset.color });
    }
    syncPresetSelection(this.host.preferences.highlightColor);
  }
}
