import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import { extname, join, relative } from "node:path";

const root = process.cwd();
const pluginFiles = await collect(join(root, "src"), ".ts");
const coreFiles = await collect(join(root, "packages", "core", "src"), ".ts");
const cliFiles = await collect(join(root, "packages", "cli", "src"), ".ts");
const runtimeFiles = [...pluginFiles, ...coreFiles, ...cliFiles];
const pluginRuntime = await joined([...pluginFiles, ...coreFiles]);
const allRuntime = await joined(runtimeFiles);
const styles = await readFile(join(root, "styles.css"), "utf8");
const manifest = JSON.parse(
  await readFile(join(root, "manifest.json"), "utf8"),
) as { id: string; isDesktopOnly: boolean };

const forbiddenEverywhere: Array<[string, RegExp]> = [
  ["dynamic evaluation", /\beval\s*\(|\bnew\s+Function\s*\(/],
  ["system process API", /node:(?:child_process|cluster)|from\s+["']child_process["']/],
  ["network socket API", /node:(?:http|https|net|tls|dgram)|\bWebSocket\s*\(|\bXMLHttpRequest\b|\bfetch\s*\(/],
  ["shell command", /\b(?:exec|execFile|spawn|fork)\s*\(/],
];
for (const [label, pattern] of forbiddenEverywhere) {
  assert.doesNotMatch(allRuntime, pattern, `Runtime contains forbidden ${label}.`);
}

for (const legacy of [
  "master-plan-recall-suite",
  "operatingMode",
  "ActivationModal",
  "processFrontMatter",
  "회상모드",
]) {
  assert.equal(
    pluginRuntime.includes(legacy),
    false,
    `Plugin runtime still contains legacy dependency: ${legacy}`,
  );
}

assert.equal(manifest.id, "blankmark");
assert.equal(manifest.isDesktopOnly, false);
assert.doesNotMatch(pluginRuntime, /\bhotkeys\s*:/, "Plugin must not claim a default shortcut.");
assert.doesNotMatch(styles, /recall-floating-property|file-properties|\.magic-pen\s*\{/);
assert.match(styles, /\.blankmark-overlay\s*\{/);
assert.match(styles, /env\(safe-area-inset-bottom/);
assert.match(styles, /\.blankmark-highlight-control\s*\{/);
assert.match(styles, /button\.blankmark-color-action\s*\{/);
assert.match(styles, /button\.blankmark-color-preset\s*\{/);
assert.match(styles, /button\.blankmark-color-preset\.is-custom/);
assert.match(styles, /button\.blankmark-color-preset:focus-visible/);

const importantCount = (styles.match(/!important/g) ?? []).length;
// 21 base concealment rules, 7 bbox concealment fallbacks, and 2 unified
// highlighter-color overrides for inline HTML and MathJax backgrounds.
const maxScopedImportantRules = 30;
assert.ok(
  importantCount <= maxScopedImportantRules,
  `Scoped concealment CSS unexpectedly grew to ${importantCount} !important rules.`,
);

const bundlePath = join(root, "main.js");
if (await exists(bundlePath)) {
  const bundle = await readFile(bundlePath, "utf8");
  assert.ok(bundle.length > 1_000, "Plugin bundle is unexpectedly empty.");
  assert.ok(bundle.length < 1_000_000, "Plugin bundle exceeds the release size guardrail.");
  assert.doesNotMatch(bundle, /master-plan-recall-suite|processFrontMatter|ActivationModal/);
}

process.stdout.write(
  `${JSON.stringify({
    passed: true,
    runtimeFiles: runtimeFiles.length,
    importantCount,
    capabilities: {
      network: false,
      dynamicEvaluation: false,
      systemCommands: false,
      frontmatterState: false,
    },
  })}\n`,
);

async function collect(directory: string, extension: string): Promise<string[]> {
  const output: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) output.push(...(await collect(path, extension)));
    else if (extname(entry.name) === extension) output.push(path);
  }
  return output.sort();
}

async function joined(paths: string[]): Promise<string> {
  const blocks: string[] = [];
  for (const path of paths) {
    blocks.push(`\n/* ${relative(root, path)} */\n`, await readFile(path, "utf8"));
  }
  return blocks.join("");
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}
