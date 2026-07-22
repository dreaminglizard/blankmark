import {
  chmod,
  lstat,
  mkdir,
  open,
  readFile,
  realpath,
  readdir,
  rename,
  rm,
  stat,
} from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import {
  dirname,
  extname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import { platform } from "node:os";
import { normalizeNotePath } from "../../core/src/state";
import { CliError } from "./protocol";

export interface LoadedMarkdown {
  vault: string;
  absolutePath: string;
  relativePath: string;
  bytes: Buffer;
  text: string;
  sha256: string;
  mode: number;
}

export function sha256Bytes(value: Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

export function sha256Text(value: string): string {
  return sha256Bytes(Buffer.from(value, "utf8"));
}

export async function loadMarkdown(
  vault: string,
  requestedPath: string,
): Promise<LoadedMarkdown> {
  const root = await realpath(vault);
  const candidate = isAbsolute(requestedPath)
    ? resolve(requestedPath)
    : resolve(root, requestedPath);
  let absolutePath: string;
  try {
    absolutePath = await realpath(candidate);
  } catch {
    throw new CliError("file-not-found", "The Markdown file does not exist.", {
      path: requestedPath,
    });
  }
  const rel = relative(root, absolutePath);
  if (!insideRoot(rel)) {
    throw new CliError("path-outside-vault", "The file resolves outside the registered vault.", {
      path: requestedPath,
    });
  }
  const normalized = normalizeNotePath(rel.split(sep).join("/"));
  if (normalized.split("/").some((segment) => segment.startsWith("."))) {
    throw new CliError("path-not-allowed", "Hidden vault areas cannot be edited by Blankmark CLI.", {
      path: normalized,
    });
  }
  if (extname(absolutePath).toLowerCase() !== ".md") {
    throw new CliError("not-markdown", "Blankmark CLI only edits Markdown files.", {
      path: normalized,
    });
  }
  const info = await lstat(absolutePath);
  if (!info.isFile()) {
    throw new CliError("file-not-found", "The requested path is not a file.", {
      path: normalized,
    });
  }
  const bytes = await readFile(absolutePath);
  let text: string;
  try {
    text = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true,
    }).decode(bytes);
  } catch {
    throw new CliError("invalid-utf8", "The Markdown file is not valid UTF-8.", {
      path: normalized,
    });
  }
  return {
    vault: root,
    absolutePath,
    relativePath: normalized,
    bytes,
    text,
    sha256: sha256Bytes(bytes),
    mode: info.mode,
  };
}

export async function atomicReplaceMarkdown(
  file: LoadedMarkdown,
  output: string,
  expectedSha256: string,
): Promise<string> {
  const before = await readFile(file.absolutePath);
  const currentHash = sha256Bytes(before);
  if (currentHash !== expectedSha256) {
    throw new CliError("content-conflict", "The note changed after it was inspected.", {
      expectedSha256,
      actualSha256: currentHash,
      path: file.relativePath,
    });
  }
  const outputBytes = Buffer.from(output, "utf8");
  const outputHash = sha256Bytes(outputBytes);
  const temporary = join(
    dirname(file.absolutePath),
    `.${randomUUID()}.${file.absolutePath.split(/[\\/]/).at(-1) ?? "note"}.blankmark.tmp`,
  );
  let handle: Awaited<ReturnType<typeof open>> | null = null;
  try {
    handle = await open(temporary, "wx", file.mode);
    await handle.writeFile(outputBytes);
    await handle.sync();
    await handle.close();
    handle = null;
    await chmod(temporary, file.mode);
    const secondHash = sha256Bytes(await readFile(file.absolutePath));
    if (secondHash !== expectedSha256) {
      throw new CliError("content-conflict", "The note changed while the update was prepared.", {
        expectedSha256,
        actualSha256: secondHash,
        path: file.relativePath,
      });
    }
    await rename(temporary, file.absolutePath);
    const verifiedHash = sha256Bytes(await readFile(file.absolutePath));
    if (verifiedHash !== outputHash) {
      throw new Error("The updated note did not match the prepared content.");
    }
    return outputHash;
  } catch (error) {
    await handle?.close().catch(() => undefined);
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}

export async function listMarkdownFiles(
  vault: string,
  requestedPath = ".",
): Promise<string[]> {
  const root = await realpath(vault);
  const candidate = resolve(root, requestedPath);
  let target: string;
  try {
    target = await realpath(candidate);
  } catch {
    throw new CliError("file-not-found", "The audit path does not exist.", {
      path: requestedPath,
    });
  }
  const rel = relative(root, target);
  if (!insideRoot(rel)) {
    throw new CliError("path-outside-vault", "The audit path resolves outside the vault.");
  }
  const targetInfo = await stat(target);
  if (targetInfo.isFile()) {
    const loaded = await loadMarkdown(root, target);
    return [loaded.absolutePath];
  }
  const output: string[] = [];
  await walk(target, output);
  output.sort((left, right) => left.localeCompare(right));
  return output;
}

async function walk(folder: string, output: string[]): Promise<void> {
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const path = join(folder, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) await walk(path, output);
    else if (entry.isFile() && extname(entry.name).toLowerCase() === ".md") {
      output.push(path);
    }
  }
}

export function offsetPosition(text: string, offset: number): {
  line: number;
  column: number;
} {
  const bounded = Math.max(0, Math.min(text.length, offset));
  let line = 1;
  let lineStart = 0;
  for (let index = 0; index < bounded; index += 1) {
    if (text[index] === "\n") {
      line += 1;
      lineStart = index + 1;
    }
  }
  return { line, column: bounded - lineStart + 1 };
}

export function contentPreview(text: string, from: number, to: number): string {
  const content = text.slice(from, to).replace(/\r?\n/g, "\\n");
  return content.length <= 160 ? content : `${content.slice(0, 157)}…`;
}

export async function ensureStateDirectories(vault: string): Promise<void> {
  await mkdir(join(vault, ".blankmark", "state", "v1"), { recursive: true });
}

function insideRoot(relativePath: string): boolean {
  if (relativePath === "") return true;
  if (relativePath === ".." || relativePath.startsWith(`..${sep}`)) return false;
  if (isAbsolute(relativePath)) return false;
  if (platform() === "win32" && /^[A-Za-z]:/.test(relativePath)) return false;
  return true;
}
