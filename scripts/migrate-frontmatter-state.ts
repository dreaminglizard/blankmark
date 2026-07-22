import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import {
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import {
  parseNoteState,
  serializeNoteState,
  stateEntryPath,
  STATE_ROOT,
} from "../packages/core/src/state";

const LEGACY_PROPERTY = "회상모드";
const args = parseArgs(process.argv.slice(2));
const vault = resolve(required(args, "vault"));
const apply = args.flags.has("apply");
const expectedCount = Number(required(args, "expected-count"));
const backup = args.values.get("backup");

assert.ok(Number.isSafeInteger(expectedCount) && expectedCount >= 0);
assert.ok((await stat(vault)).isDirectory(), "Vault path must be a directory.");
if (apply) assert.ok(backup, "--backup is required with --apply.");

const paths = await listMarkdown(vault);
assert.equal(
  paths.length,
  expectedCount,
  `Expected ${expectedCount} Markdown files but found ${paths.length}.`,
);

const plans: MigrationPlan[] = [];
for (const absolutePath of paths) {
  const relativePath = normalizeRelative(relative(vault, absolutePath));
  const bytes = await readFile(absolutePath);
  const decoded = decodeUtf8(bytes, relativePath);
  const migration = removeLegacyProperty(decoded.text, relativePath);
  plans.push({
    absolutePath,
    relativePath,
    beforeBytes: bytes,
    beforeSha256: sha256(bytes),
    afterText: migration.output,
    enabled: migration.enabled,
    bom: decoded.bom,
  });
}

if (backup) await verifyBackup(resolve(backup), plans);

const enabled = plans.filter((plan) => plan.enabled);
const disabled = plans.length - enabled.length;
const uniqueEntries = new Set<string>();
for (const plan of enabled) uniqueEntries.add(await stateEntryPath(plan.relativePath));
assert.equal(uniqueEntries.size, enabled.length, "State entry hash collision detected.");

if (apply) {
  await mkdir(join(vault, ...STATE_ROOT.split("/")), { recursive: true });

  // Persist enabled state before removing the legacy property so an interrupted
  // migration cannot lose an ON state.
  for (const plan of enabled) {
    const entry = join(vault, ...(await stateEntryPath(plan.relativePath)).split("/"));
    await atomicWrite(entry, Buffer.from(serializeNoteState(plan.relativePath), "utf8"));
    const verified = parseNoteState(await readFile(entry, "utf8"), plan.relativePath);
    assert.ok(verified, `State verification failed for ${plan.relativePath}.`);
  }

  for (const plan of plans) {
    const latest = await readFile(plan.absolutePath);
    assert.equal(
      sha256(latest),
      plan.beforeSha256,
      `Note changed during migration: ${plan.relativePath}`,
    );
    const payload = Buffer.from(`${plan.bom ? "\uFEFF" : ""}${plan.afterText}`, "utf8");
    await atomicWrite(plan.absolutePath, payload);
  }

  for (const plan of plans) {
    const verified = decodeUtf8(await readFile(plan.absolutePath), plan.relativePath);
    assert.equal(
      countLegacyProperty(verified.text),
      0,
      `Legacy property remains in ${plan.relativePath}.`,
    );
  }
}

process.stdout.write(
  `${JSON.stringify(
    {
      passed: true,
      applied: apply,
      vault,
      markdownFiles: plans.length,
      importedState: { on: enabled.length, off: disabled },
      enabledNotes: enabled.map((plan) => plan.relativePath),
      backupVerified: Boolean(backup),
      frontmatterBodyPreserved: true,
    },
    null,
    2,
  )}\n`,
);

interface MigrationPlan {
  absolutePath: string;
  relativePath: string;
  beforeBytes: Buffer;
  beforeSha256: string;
  afterText: string;
  enabled: boolean;
  bom: boolean;
}

function removeLegacyProperty(
  text: string,
  path: string,
): { output: string; enabled: boolean } {
  const lines = splitLines(text);
  assert.ok(lines.length > 1 && /^---[ \t]*(?:\r?\n|$)/.test(lines[0]!), `${path}: missing frontmatter.`);
  let close = -1;
  for (let index = 1; index < lines.length; index += 1) {
    if (/^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.test(lines[index]!)) {
      close = index;
      break;
    }
  }
  assert.ok(close > 0, `${path}: unclosed frontmatter.`);
  const matches: Array<{ index: number; enabled: boolean }> = [];
  const pattern = new RegExp(`^${LEGACY_PROPERTY}:[ \\t]*(true|false)[ \\t]*(?:#.*)?(?:\\r?\\n|$)$`, "i");
  for (let index = 1; index < close; index += 1) {
    const match = lines[index]!.match(pattern);
    if (match) matches.push({ index, enabled: match[1]!.toLowerCase() === "true" });
    else if (new RegExp(`^${LEGACY_PROPERTY}[ \\t]*:`).test(lines[index]!)) {
      throw new Error(`${path}: ${LEGACY_PROPERTY} must be a plain Boolean.`);
    }
  }
  assert.equal(matches.length, 1, `${path}: expected exactly one ${LEGACY_PROPERTY} property.`);
  const match = matches[0]!;
  lines.splice(match.index, 1);
  return { output: lines.join(""), enabled: match.enabled };
}

function countLegacyProperty(text: string): number {
  return splitLines(text).filter((line) =>
    new RegExp(`^${LEGACY_PROPERTY}[ \\t]*:`).test(line),
  ).length;
}

function splitLines(text: string): string[] {
  return text.match(/.*?(?:\r\n|\n|$)/g)?.filter((line) => line.length > 0) ?? [];
}

function decodeUtf8(bytes: Buffer, path: string): { text: string; bom: boolean } {
  const bom = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  const body = bom ? bytes.subarray(3) : bytes;
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(body), bom };
  } catch {
    throw new Error(`${path}: file is not valid UTF-8.`);
  }
}

async function listMarkdown(directory: string): Promise<string[]> {
  const output: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) output.push(...(await listMarkdown(path)));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) output.push(path);
  }
  return output.sort((a, b) => a.localeCompare(b));
}

async function verifyBackup(directory: string, plans: MigrationPlan[]): Promise<void> {
  assert.ok((await stat(directory)).isDirectory(), "Backup path must be a directory.");
  for (const plan of plans) {
    const backupPath = join(directory, ...plan.relativePath.split("/"));
    const backupBytes = await readFile(backupPath);
    assert.equal(
      sha256(backupBytes),
      plan.beforeSha256,
      `Backup mismatch for ${plan.relativePath}.`,
    );
  }
}

async function atomicWrite(target: string, bytes: Buffer): Promise<void> {
  await mkdir(dirname(target), { recursive: true });
  const temporary = join(dirname(target), `.${randomUUID()}.blankmark-migration.tmp`);
  try {
    await writeFile(temporary, bytes, { flag: "wx" });
    await rename(temporary, target);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function normalizeRelative(path: string): string {
  return path.split(sep).join("/").normalize("NFC");
}

function parseArgs(values: string[]): { values: Map<string, string>; flags: Set<string> } {
  const map = new Map<string, string>();
  const flags = new Set<string>();
  for (let index = 0; index < values.length; index += 1) {
    const token = values[index]!;
    assert.ok(token.startsWith("--"), `Unexpected argument: ${token}`);
    const name = token.slice(2);
    if (name === "apply") {
      flags.add(name);
      continue;
    }
    const value = values[index + 1];
    assert.ok(value && !value.startsWith("--"), `Missing value for --${name}.`);
    map.set(name, value);
    index += 1;
  }
  return { values: map, flags };
}

function required(
  parsed: { values: Map<string, string> },
  name: string,
): string {
  const value = parsed.values.get(name);
  assert.ok(value, `Missing --${name}.`);
  return value;
}
