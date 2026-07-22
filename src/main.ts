import {
  MarkdownView,
  Notice,
  Plugin,
  TFile,
  type Editor,
} from "obsidian";
import { normalizeMarkerColor } from "../packages/core/src/config";
import type { TransformCommand } from "../packages/core/src/transform";
import {
  DEFAULT_PREFERENCES,
  STATE_POLL_MS,
  normalizeCustomHighlightColors,
  normalizePreferences,
  type BlankmarkPreferences,
  type CommandId,
  type LanguageMode,
  type Locale,
} from "./constants";
import { applyEditorTransform } from "./editor/apply-transform";
import { createConcealExtension } from "./editor/conceal-extension";
import { dictionary, resolveLocale } from "./i18n";
import { createReadingProcessor } from "./render/reading-processor";
import { BlankmarkSettingsTab } from "./settings";
import { NoteStateService } from "./state/note-state-service";
import { LeafControlManager } from "./ui/leaf-controls";

export default class BlankmarkPlugin extends Plugin {
  preferences: BlankmarkPreferences = { ...DEFAULT_PREFERENCES };
  private state!: NoteStateService;
  private controls!: LeafControlManager;
  private commandIds = new Set<CommandId>();
  private saveQueue: Promise<void> = Promise.resolve();

  get locale(): Locale {
    return resolveLocale(this.preferences.language);
  }

  async onload(): Promise<void> {
    await this.loadPreferences();
    this.state = new NoteStateService(this.app, () => {
      new Notice(dictionary(this.locale).stateSaveFailed);
    });
    await this.state.initialize();
    this.controls = new LeafControlManager(this.app, this.state, {
      locale: () => this.locale,
      markerColor: () => this.preferences.highlightColor,
    });

    this.registerEditorExtension(createConcealExtension());
    this.registerMarkdownPostProcessor(createReadingProcessor(), 100);
    this.addSettingTab(new BlankmarkSettingsTab(this));
    this.registerLocalizedCommands();
    this.registerEvents();

    this.app.workspace.onLayoutReady(() => {
      this.controls.start();
      void this.controls.refreshTargetState();
    });
  }

  onunload(): void {
    this.controls?.stop();
  }

  async onExternalSettingsChange(): Promise<void> {
    await this.loadPreferences();
    this.registerLocalizedCommands();
    this.controls.refresh();
  }

  async updateLanguage(language: LanguageMode): Promise<void> {
    if (this.preferences.language === language) return;
    this.preferences.language = language;
    await this.savePreferences();
    this.registerLocalizedCommands();
    this.controls.refresh();
  }

  async updateHighlightColor(color: string): Promise<void> {
    const normalized = normalizeMarkerColor(color);
    if (this.preferences.highlightColor === normalized) return;
    this.preferences.highlightColor = normalized;
    await this.savePreferences();
    this.controls?.refresh();
  }

  async addCustomHighlightColor(color: string): Promise<boolean> {
    const next = normalizeCustomHighlightColors([
      ...this.preferences.customHighlightColors,
      color,
    ]);
    if (next.length === this.preferences.customHighlightColors.length) {
      return false;
    }
    this.preferences.customHighlightColors = next;
    await this.savePreferences();
    return true;
  }

  async removeCustomHighlightColor(color: string): Promise<boolean> {
    const normalized = normalizeMarkerColor(color);
    const next = this.preferences.customHighlightColors.filter(
      (candidate) => candidate !== normalized,
    );
    if (next.length === this.preferences.customHighlightColors.length) {
      return false;
    }
    this.preferences.customHighlightColors = next;
    await this.savePreferences();
    return true;
  }

  private async loadPreferences(): Promise<void> {
    this.preferences = normalizePreferences(await this.loadData());
  }

  private async savePreferences(): Promise<void> {
    const snapshot: BlankmarkPreferences = { ...this.preferences };
    const action = this.saveQueue.then(() => this.saveData(snapshot));
    this.saveQueue = action.catch(() => undefined);
    await action;
  }

  private registerLocalizedCommands(): void {
    for (const id of this.commandIds) this.removeCommand(id);
    this.commandIds.clear();
    const messages = dictionary(this.locale);

    this.addCommand({
      id: "toggle-blank-mode",
      name: messages.commandToggle,
      checkCallback: (checking) => {
        const file = this.controls.getTargetFile();
        const available = file instanceof TFile;
        if (!checking && available) void this.state.toggle(file);
        return available;
      },
    });
    this.commandIds.add("toggle-blank-mode");

    this.registerEditorCommand("mark-smart", messages.commandSmart, "smart");
    this.registerEditorCommand(
      "mark-markdown",
      messages.commandMarkdown,
      "markdown",
    );
    this.registerEditorCommand("mark-html", messages.commandHtml, "html");
    this.registerEditorCommand("mark-math", messages.commandMath, "bbox");
    this.registerEditorCommand("remove-marker", messages.commandRemove, "remove");
  }

  private registerEditorCommand(
    id: CommandId,
    name: string,
    command: TransformCommand,
  ): void {
    this.addCommand({
      id,
      name,
      editorCheckCallback: (checking, editor: Editor, view) => {
        const available =
          view instanceof MarkdownView && view.getMode() === "source";
        if (!checking && available) {
          applyEditorTransform(
            editor,
            command,
            this.preferences.highlightColor,
            this.locale,
          );
        }
        return available;
      },
    });
    this.commandIds.add(id);
  }

  private registerEvents(): void {
    const refresh = () => {
      this.controls.refresh();
      void this.controls.refreshTargetState();
    };
    this.registerEvent(this.app.workspace.on("active-leaf-change", refresh));
    this.registerEvent(this.app.workspace.on("file-open", refresh));
    this.registerEvent(this.app.workspace.on("layout-change", () => this.controls.refresh()));
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        if (file instanceof TFile) {
          void this.state.handleRename(file, oldPath).catch(() =>
            new Notice(dictionary(this.locale).stateSaveFailed),
          );
        }
        this.controls.refresh();
      }),
    );
    this.registerEvent(
      this.app.vault.on("delete", (file) => {
        if (file instanceof TFile) {
          void this.state.handleDelete(file).catch(() =>
            new Notice(dictionary(this.locale).stateSaveFailed),
          );
        }
        this.controls.refresh();
      }),
    );
    this.registerDomEvent(window, "resize", () => this.controls.refresh());
    this.registerDomEvent(window, "focus", refresh);
    this.registerDomEvent(document, "visibilitychange", () => {
      if (document.visibilityState === "visible") refresh();
    });
    this.registerInterval(
      window.setInterval(() => {
        if (document.visibilityState === "visible") {
          void this.controls.refreshTargetState();
        }
      }, STATE_POLL_MS),
    );
  }
}
