import {
  MarkdownView,
  Menu,
  type App,
  type TFile,
  type WorkspaceLeaf,
  setIcon,
} from "obsidian";
import type { TransformCommand } from "../../packages/core/src/transform";
import {
  ACTIVE_LEAF_CLASS,
  BLANKS_ON_CLASS,
  LEAF_HOST_CLASS,
  type Locale,
} from "../constants";
import { applyEditorTransform } from "../editor/apply-transform";
import { dictionary } from "../i18n";
import type { NoteStateService } from "../state/note-state-service";

export interface LeafControlContext {
  locale(): Locale;
  markerColor(): string;
}

class LeafController {
  private overlay: HTMLDivElement;
  private controls: HTMLDivElement;
  private markerButton: HTMLButtonElement;
  private toggleButton: HTMLButtonElement;
  private toggleIcon: HTMLSpanElement;
  private toggleLabel: HTMLSpanElement;
  private toggleState: HTMLSpanElement;

  constructor(
    readonly view: MarkdownView,
    private state: NoteStateService,
    private context: LeafControlContext,
  ) {
    const host = view.containerEl;
    host.addClass(LEAF_HOST_CLASS);
    this.overlay = host.createDiv({ cls: "blankmark-overlay" });
    this.controls = this.overlay.createDiv({ cls: "blankmark-controls" });

    this.markerButton = this.controls.createEl("button", {
      cls: "blankmark-icon-button",
      attr: {
        type: "button",
        "aria-haspopup": "menu",
        "aria-expanded": "false",
      },
    });
    setIcon(this.markerButton, "highlighter");
    this.markerButton.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!this.markerButton.disabled) this.showMarkerMenu(event);
    });

    this.toggleButton = this.controls.createEl("button", {
      cls: "blankmark-toggle-button",
      attr: { type: "button" },
    });
    this.toggleIcon = this.toggleButton.createSpan({
      cls: "blankmark-toggle-icon",
    });
    this.toggleLabel = this.toggleButton.createSpan({
      cls: "blankmark-toggle-label",
    });
    this.toggleState = this.toggleButton.createSpan({
      cls: "blankmark-toggle-state",
    });
    this.toggleButton.createSpan({
      cls: "blankmark-toggle-dot",
      attr: { "aria-hidden": "true" },
    });
    this.toggleButton.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const file = this.view.file;
      if (file && !this.toggleButton.disabled) void this.state.toggle(file);
    });
  }

  sync(active: boolean): void {
    const messages = dictionary(this.context.locale());
    const file = this.view.file;
    const enabled = file ? this.state.getState(file) : false;
    const busy = file ? this.state.isBusy(file) : false;
    const loaded = file ? this.state.isLoaded(file) : false;
    const corrupt = file ? this.state.isCorrupt(file) : false;
    const editing = this.view.getMode() === "source";
    const host = this.view.containerEl;

    host.style.setProperty(
      "--blankmark-marker-color",
      this.context.markerColor(),
    );
    host.toggleClass(ACTIVE_LEAF_CLASS, active);
    host.toggleClass(BLANKS_ON_CLASS, active && enabled);
    this.controls.toggleClass("is-visible", active && Boolean(file));

    this.markerButton.disabled = !active || !editing || !file;
    this.markerButton.toggleClass("is-visible", active && editing && Boolean(file));
    this.markerButton.setAttr("aria-disabled", String(this.markerButton.disabled));
    this.markerButton.setAttr("aria-label", messages.markerMenu);
    this.markerButton.title = editing
      ? messages.markerMenu
      : messages.markerMenuEditingOnly;

    this.toggleButton.disabled = !active || !file || busy || !loaded || corrupt;
    this.toggleButton.toggleClass("is-busy", busy || !loaded);
    this.toggleButton.toggleClass("is-corrupt", corrupt);
    this.toggleButton.dataset.state = enabled ? "on" : "off";
    this.toggleButton.setAttr("aria-pressed", String(enabled));
    const aria = busy || !loaded
      ? messages.ariaSaving
      : enabled
        ? messages.ariaTurnOff
        : messages.ariaTurnOn;
    this.toggleButton.setAttr("aria-label", corrupt ? messages.stateCorrupt : aria);
    this.toggleButton.title = corrupt ? messages.stateCorrupt : aria;
    setIcon(this.toggleIcon, enabled ? "eye-off" : "eye");
    this.toggleLabel.setText(messages.buttonLabel);
    this.toggleState.setText(
      busy || !loaded
        ? messages.stateSaving
        : enabled
          ? messages.stateOn
          : messages.stateOff,
    );
  }

  destroy(): void {
    this.overlay.remove();
    this.view.containerEl.style.removeProperty("--blankmark-marker-color");
    this.view.containerEl.removeClass(
      LEAF_HOST_CLASS,
      ACTIVE_LEAF_CLASS,
      BLANKS_ON_CLASS,
    );
  }

  private showMarkerMenu(event: MouseEvent): void {
    const messages = dictionary(this.context.locale());
    const menu = new Menu();
    this.markerButton.setAttr("aria-expanded", "true");
    menu.onHide(() => this.markerButton.setAttr("aria-expanded", "false"));
    const add = (title: string, icon: string, command: TransformCommand) => {
      menu.addItem((item) =>
        item
          .setTitle(title)
          .setIcon(icon)
          .onClick(() =>
            applyEditorTransform(
              this.view.editor,
              command,
              this.context.markerColor(),
              this.context.locale(),
            ),
          ),
      );
    };
    add(messages.menuSmart, "wand-sparkles", "smart");
    add(messages.menuMarkdown, "equal", "markdown");
    add(messages.menuHtml, "code-xml", "html");
    add(messages.menuMath, "sigma", "bbox");
    menu.addSeparator();
    add(messages.menuRemove, "eraser", "remove");
    if (event.detail === 0) {
      const rect = this.markerButton.getBoundingClientRect();
      menu.showAtPosition(
        { x: rect.right, y: rect.top, left: true },
        this.markerButton.ownerDocument,
      );
    } else {
      menu.showAtMouseEvent(event);
    }
  }
}

export class LeafControlManager {
  private controllers = new Map<WorkspaceLeaf, LeafController>();
  private unsubscribe: (() => void) | null = null;
  private running = false;

  constructor(
    private app: App,
    private state: NoteStateService,
    private context: LeafControlContext,
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.unsubscribe = this.state.subscribe(() => this.refresh());
    this.refresh();
  }

  stop(): void {
    this.running = false;
    this.unsubscribe?.();
    this.unsubscribe = null;
    for (const controller of this.controllers.values()) controller.destroy();
    this.controllers.clear();
  }

  refresh(): void {
    if (!this.running) return;
    const rootLeaves = new Set<WorkspaceLeaf>();
    this.app.workspace.iterateRootLeaves((leaf) => {
      if (leaf.view instanceof MarkdownView) rootLeaves.add(leaf);
    });

    for (const [leaf, controller] of this.controllers) {
      if (!rootLeaves.has(leaf) || controller.view !== leaf.view) {
        controller.destroy();
        this.controllers.delete(leaf);
      }
    }
    for (const leaf of rootLeaves) {
      if (!this.controllers.has(leaf)) {
        this.controllers.set(
          leaf,
          new LeafController(leaf.view as MarkdownView, this.state, this.context),
        );
      }
    }

    const target = this.app.workspace.getMostRecentLeaf();
    for (const [leaf, controller] of this.controllers) {
      controller.sync(leaf === target);
    }
    const file = this.getTargetFile();
    if (file && !this.state.isLoaded(file)) void this.state.refresh(file);
  }

  async refreshTargetState(): Promise<void> {
    const file = this.getTargetFile();
    if (file) await this.state.refresh(file);
  }

  getTargetView(): MarkdownView | null {
    const leaf = this.app.workspace.getMostRecentLeaf();
    return leaf?.view instanceof MarkdownView ? leaf.view : null;
  }

  getTargetFile(): TFile | null {
    return this.getTargetView()?.file ?? null;
  }
}
