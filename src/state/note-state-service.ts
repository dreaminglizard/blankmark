import { normalizePath, type App, type TFile } from "obsidian";
import {
  STATE_ROOT,
  parseNoteState,
  serializeNoteState,
  stateEntryPath,
} from "../../packages/core/src/state";

type Listener = () => void;

interface CachedState {
  enabled: boolean;
  loaded: boolean;
  corrupt: boolean;
}

const EMPTY_STATE: CachedState = {
  enabled: false,
  loaded: false,
  corrupt: false,
};

export class NoteStateService {
  private cache = new Map<string, CachedState>();
  private pending = new Map<string, boolean>();
  private busy = new Set<string>();
  private queues = new Map<string, Promise<void>>();
  private listeners = new Set<Listener>();
  private initialized = false;

  constructor(
    private app: App,
    private onSaveError: () => void,
  ) {}

  async initialize(): Promise<void> {
    if (this.initialized) return;
    await this.ensureDirectory(".blankmark");
    await this.ensureDirectory(".blankmark/state");
    await this.ensureDirectory(STATE_ROOT);
    this.initialized = true;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getState(file: TFile): boolean {
    const pending = this.pending.get(file.path);
    if (pending !== undefined) return pending;
    return this.cache.get(file.path)?.enabled ?? false;
  }

  isLoaded(file: TFile): boolean {
    return this.cache.get(file.path)?.loaded ?? false;
  }

  isBusy(file: TFile): boolean {
    return this.busy.has(file.path);
  }

  isCorrupt(file: TFile): boolean {
    return this.cache.get(file.path)?.corrupt ?? false;
  }

  async refresh(file: TFile): Promise<void> {
    if (this.busy.has(file.path)) return;
    await this.initialize();
    const pathAtStart = file.path;
    const next = await this.read(pathAtStart);
    if (file.path !== pathAtStart || this.busy.has(pathAtStart)) return;
    const previous = this.cache.get(pathAtStart) ?? EMPTY_STATE;
    this.cache.set(pathAtStart, next);
    if (
      previous.enabled !== next.enabled ||
      previous.loaded !== next.loaded ||
      previous.corrupt !== next.corrupt
    ) {
      this.emit();
    }
  }

  async toggle(file: TFile): Promise<void> {
    const queueKey = file.path;
    const previousQueue = this.queues.get(queueKey) ?? Promise.resolve();
    const action = previousQueue.then(async () => {
      await this.initialize();
      if (!this.isLoaded(file)) await this.refresh(file);
      const pathAtStart = file.path;
      const previous = this.getState(file);
      const next = !previous;
      this.pending.set(pathAtStart, next);
      this.busy.add(pathAtStart);
      this.emit();
      try {
        await this.write(pathAtStart, next);
        const verified = await this.read(pathAtStart);
        if (verified.enabled !== next || verified.corrupt) {
          throw new Error("State verification failed.");
        }
        this.cache.set(pathAtStart, verified);
        this.pending.delete(pathAtStart);
      } catch {
        this.pending.delete(pathAtStart);
        this.cache.set(pathAtStart, {
          enabled: previous,
          loaded: true,
          corrupt: false,
        });
        this.onSaveError();
      } finally {
        this.busy.delete(pathAtStart);
        this.busy.delete(file.path);
        this.emit();
      }
    });
    this.queues.set(queueKey, action);
    await action;
    if (this.queues.get(queueKey) === action) this.queues.delete(queueKey);
  }

  async handleRename(file: TFile, oldPath: string): Promise<void> {
    await this.initialize();
    const oldState = await this.read(oldPath);
    if (oldState.enabled && !oldState.corrupt) {
      await this.write(file.path, true);
      await this.write(oldPath, false);
    }
    this.pending.delete(oldPath);
    this.busy.delete(oldPath);
    this.cache.delete(oldPath);
    this.cache.set(file.path, {
      enabled: oldState.enabled && !oldState.corrupt,
      loaded: true,
      corrupt: false,
    });
    this.emit();
  }

  async handleDelete(file: TFile): Promise<void> {
    await this.initialize();
    try {
      await this.write(file.path, false);
    } finally {
      this.pending.delete(file.path);
      this.busy.delete(file.path);
      this.cache.delete(file.path);
      this.emit();
    }
  }

  private async read(notePath: string): Promise<CachedState> {
    const adapter = this.app.vault.adapter;
    const entry = normalizePath(await stateEntryPath(notePath));
    if (!(await adapter.exists(entry))) {
      return { enabled: false, loaded: true, corrupt: false };
    }
    try {
      const parsed = parseNoteState(await adapter.read(entry), notePath);
      return {
        enabled: parsed !== null,
        loaded: true,
        corrupt: parsed === null,
      };
    } catch {
      return { enabled: false, loaded: true, corrupt: true };
    }
  }

  private async write(notePath: string, enabled: boolean): Promise<void> {
    const adapter = this.app.vault.adapter;
    const entry = normalizePath(await stateEntryPath(notePath));
    if (enabled) {
      await adapter.write(entry, serializeNoteState(notePath));
      return;
    }
    if (await adapter.exists(entry)) await adapter.remove(entry);
  }

  private async ensureDirectory(path: string): Promise<void> {
    const normalized = normalizePath(path);
    if (!(await this.app.vault.adapter.exists(normalized))) {
      await this.app.vault.adapter.mkdir(normalized);
    }
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}
