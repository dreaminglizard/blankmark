import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = process.cwd();
const rootPackage = await json<{ version: string; private: boolean }>("package.json");
const cliPackage = await json<{ version: string; name: string; files: string[] }>(
  "packages/cli/package.json",
);
const manifest = await json<{
  id: string;
  name: string;
  version: string;
  minAppVersion: string;
  isDesktopOnly: boolean;
}>("manifest.json");
const versions = await json<Record<string, string>>("versions.json");
const cliSource = await readFile(join(root, "packages/cli/src/cli.ts"), "utf8");
const releaseDocuments = await Promise.all(
  ["README.md", "README.ko.md", "packages/cli/README.md"].map((path) =>
    readFile(join(root, path), "utf8"),
  ),
);
const releaseWorkflow = await readFile(
  join(root, ".github/workflows/release.yml"),
  "utf8",
);
const releaseNotesPath = `docs/releases/${rootPackage.version}.md`;
const releaseNotes = await readFile(join(root, releaseNotesPath), "utf8");

assert.equal(rootPackage.private, true, "The repository root must not be published to npm.");
assert.equal(manifest.id, "blankmark");
assert.equal(manifest.name, "Blankmark");
assert.equal(manifest.isDesktopOnly, false);
assert.equal(manifest.version, rootPackage.version);
assert.equal(cliPackage.version, rootPackage.version);
assert.equal(versions[rootPackage.version], manifest.minAppVersion);
assert.equal(cliPackage.name, "blankmark-cli");
assert.deepEqual(cliPackage.files, ["dist", "assets", "README.md", "LICENSE"]);
assert.match(
  cliSource,
  new RegExp(`const VERSION = ["']${escapeRegExp(rootPackage.version)}["']`),
  "CLI version constant is out of sync.",
);
for (const document of releaseDocuments) {
  assert.match(
    document,
    new RegExp(`blankmark-cli-${escapeRegExp(rootPackage.version)}\\.tgz`),
    "CLI archive documentation is out of sync with the release version.",
  );
  assert.doesNotMatch(
    document,
    /npm install --global blankmark-cli(?:\s|$)/,
    "Documentation must not claim the unpublished npm package is available.",
  );
}

for (const asset of [
  "README.md",
  "README.ko.md",
  "CHANGELOG.md",
  "LICENSE",
]) {
  assert.match(
    releaseWorkflow,
    new RegExp(escapeRegExp(asset)),
    `${asset} must be attached to every GitHub release.`,
  );
}
assert.match(releaseWorkflow, /--notes-file/);
assert.doesNotMatch(releaseWorkflow, /--generate-notes/);
assert.match(releaseNotes, /## 한국어/);
assert.match(releaseNotes, /## English/);
assert.match(releaseNotes, /### 수동 설치/);
assert.match(releaseNotes, /### Manual installation/);
assert.match(releaseNotes, /README\.ko\.md/);
assert.match(releaseNotes, /README\.md/);

const required = [
  "main.js",
  "manifest.json",
  "styles.css",
  "README.md",
  "README.ko.md",
  "LICENSE",
  "packages/cli/dist/blankmark.js",
  "packages/cli/README.md",
  "packages/cli/LICENSE",
  "packages/cli/assets/codex/SKILL.md",
  "packages/cli/assets/codex/AGENTS.block.md",
  releaseNotesPath,
];
const sizes: Record<string, number> = {};
for (const path of required) {
  const info = await stat(join(root, path));
  assert.ok(info.isFile(), `${path} must be a file.`);
  assert.ok(info.size > 0, `${path} must not be empty.`);
  sizes[path] = info.size;
}

const cliBundle = await readFile(join(root, "packages/cli/dist/blankmark.js"), "utf8");
assert.ok(cliBundle.startsWith("#!/usr/bin/env node"));
assert.doesNotMatch(cliBundle, /node:(?:child_process|http|https|net|tls)|\bfetch\s*\(/);
await auditBuiltCli();

process.stdout.write(
  `${JSON.stringify({ passed: true, version: rootPackage.version, files: sizes })}\n`,
);

async function json<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(join(root, path), "utf8")) as T;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function auditBuiltCli(): Promise<void> {
  const temporary = await mkdtemp(join(tmpdir(), "blankmark-release-audit-"));
  const vault = join(temporary, "한글 볼트");
  const configHome = join(temporary, "config");
  const agentHome = join(temporary, "agent-home");
  const executable = join(root, "packages/cli/dist/blankmark.js");
  await mkdir(vault, { recursive: true });
  await writeFile(join(vault, "노트.md"), "정답은 ==42==이다.\n", "utf8");
  const env = {
    ...process.env,
    BLANKMARK_CONFIG_HOME: configHome,
    BLANKMARK_AGENT_HOME: agentHome,
  };
  try {
    run([executable, "vault", "add", "--vault", vault, "--apply", "--json"], env);
    run([executable, "agent", "install", "--vault", vault, "--apply", "--json"], env);
    const skill = await readFile(
      join(agentHome, ".agents", "skills", "blankmark", "SKILL.md"),
      "utf8",
    );
    assert.match(skill, /blankmark-managed-v1/);
    run([executable, "agent", "uninstall", "--vault", vault, "--apply", "--json"], env);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

function run(arguments_: string[], env: NodeJS.ProcessEnv): void {
  const result = spawnSync(process.execPath, arguments_, {
    cwd: root,
    env,
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
}
