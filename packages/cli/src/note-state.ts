import {
  access,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import {
  STATE_ROOT,
  isStateEntryFilename,
  normalizeNotePath,
  parseNoteState,
  serializeNoteState,
  stateEntryPath,
} from "../../core/src/state";

export interface ReadNoteState {
  enabled: boolean;
  corrupt: boolean;
  entryPath: string;
}

export interface StateAudit {
  entries: number;
  valid: number;
  corrupt: string[];
  orphaned: string[];
  unexpected: string[];
}

export async function readNoteState(
  vault: string,
  notePath: string,
): Promise<ReadNoteState> {
  const normalized = normalizeNotePath(notePath);
  const relativeEntry = await stateEntryPath(normalized);
  const entryPath = join(vault, ...relativeEntry.split("/"));
  try {
    const parsed = parseNoteState(await readFile(entryPath, "utf8"), normalized);
    return { enabled: parsed !== null, corrupt: parsed === null, entryPath };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { enabled: false, corrupt: false, entryPath };
    }
    return { enabled: false, corrupt: true, entryPath };
  }
}

export async function writeNoteState(
  vault: string,
  notePath: string,
  enabled: boolean,
): Promise<void> {
  const current = await readNoteState(vault, notePath);
  if (enabled) {
    await mkdir(dirname(current.entryPath), { recursive: true });
    await atomicWrite(current.entryPath, serializeNoteState(notePath));
    return;
  }
  await rm(current.entryPath, { force: true });
}

export async function auditNoteState(vault: string): Promise<StateAudit> {
  const folder = join(vault, ...STATE_ROOT.split("/"));
  const result: StateAudit = {
    entries: 0,
    valid: 0,
    corrupt: [],
    orphaned: [],
    unexpected: [],
  };
  let names: string[];
  try {
    names = await readdir(folder);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return result;
    throw error;
  }
  for (const name of names.sort()) {
    if (!isStateEntryFilename(name)) {
      result.unexpected.push(name);
      continue;
    }
    result.entries += 1;
    const path = join(folder, name);
    let source: string;
    try {
      source = await readFile(path, "utf8");
    } catch {
      result.corrupt.push(name);
      continue;
    }
    const parsed = parseNoteState(source);
    if (!parsed || (await stateEntryPath(parsed.path)).split("/").at(-1) !== name) {
      result.corrupt.push(name);
      continue;
    }
    result.valid += 1;
    try {
      await access(join(vault, ...parsed.path.split("/")));
    } catch {
      result.orphaned.push(parsed.path);
    }
  }
  return result;
}

async function atomicWrite(target: string, content: string): Promise<void> {
  const temporary = join(dirname(target), `.${randomUUID()}.blankmark-state.tmp`);
  try {
    await writeFile(temporary, content, { encoding: "utf8", flag: "wx" });
    await rename(temporary, target);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}
