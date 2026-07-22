import {
  ColorComponent,
  PluginSettingTab,
  Setting,
  setIcon,
} from "obsidian";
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
    const host = this.host;
    const messages = dictionary(this.host.locale);
    const presetButtons: Array<{
      button: HTMLButtonElement;
      color: string;
    }> = [];
    const builtInColors = new Set<string>(
      HIGHLIGHT_COLOR_PRESETS.map((preset) => preset.color),
    );
    function syncPresetSelection(color: string) {
      const normalized = normalizeMarkerColor(color);
      for (const preset of presetButtons) {
        const selected = preset.color === normalized;
        preset.button.toggleClass("is-selected", selected);
        preset.button.setAttr("aria-pressed", String(selected));
      }
      const custom = host.preferences.customHighlightColors.includes(
        normalized,
      );
      const known = custom || builtInColors.has(normalized);
      addPresetButton.disabled = known;
      addPresetButton.setAttr("aria-disabled", String(known));
      removePresetButton.disabled = !custom;
      removePresetButton.setAttr("aria-disabled", String(!custom));
    }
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

    const colorSetting = new Setting(containerEl)
      .setName(messages.highlightColorName)
      .setDesc(messages.highlightColorDescription);
    colorSetting.controlEl.addClass("blankmark-highlight-control");

    const actionRow = colorSetting.controlEl.createDiv({
      cls: "blankmark-color-actions",
    });
    const picker = new ColorComponent(actionRow)
      .setValue(this.host.preferences.highlightColor)
      .onChange(async (value) => {
        const color = normalizeMarkerColor(value);
        await this.host.updateHighlightColor(color);
        syncPresetSelection(color);
      });

    const addPresetButton = actionRow.createEl("button", {
      cls: "blankmark-color-action",
      attr: {
        type: "button",
        title: messages.saveColorPreset,
        "aria-label": messages.saveColorPreset,
      },
    });
    setIcon(addPresetButton, "plus");
    addPresetButton.addEventListener("click", async () => {
      if (await this.host.addCustomHighlightColor(picker.getValue())) {
        this.display();
      }
    });

    const removePresetButton = actionRow.createEl("button", {
      cls: "blankmark-color-action",
      attr: {
        type: "button",
        title: messages.removeColorPreset,
        "aria-label": messages.removeColorPreset,
      },
    });
    setIcon(removePresetButton, "trash-2");
    removePresetButton.addEventListener("click", async () => {
      if (await this.host.removeCustomHighlightColor(picker.getValue())) {
        this.display();
      }
    });

    const presetGroup = colorSetting.controlEl.createDiv({
      cls: "blankmark-color-presets",
      attr: {
        role: "group",
        "aria-label": messages.colorPresetsName,
      },
    });
    const createPresetButton = (
      color: string,
      label: string,
      custom: boolean,
    ) => {
      const button = presetGroup.createEl("button", {
        cls: custom
          ? "blankmark-color-preset is-custom"
          : "blankmark-color-preset",
        attr: {
          type: "button",
          title: `${label} · ${color}`,
          "aria-label": `${label} · ${color}`,
        },
      });
      button.style.setProperty("--blankmark-preset-color", color);
      button.addEventListener("click", async () => {
        await this.host.updateHighlightColor(color);
        picker.setValue(color);
        syncPresetSelection(color);
      });
      presetButtons.push({ button, color });
    };
    for (const preset of HIGHLIGHT_COLOR_PRESETS) {
      createPresetButton(
        preset.color,
        messages.colorPresets[preset.id],
        false,
      );
    }
    for (const [index, color] of
      this.host.preferences.customHighlightColors.entries()) {
      createPresetButton(
        color,
        `${messages.customColorPreset} ${index + 1}`,
        true,
      );
    }
    syncPresetSelection(this.host.preferences.highlightColor);
  }
}
