import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { readFile, readdir, stat } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import { scanMarkers } from "../packages/core/src/scanner";

const requested = process.argv[2];
assert.ok(requested, "Usage: npm run audit:vault -- <vault-path>");
const vault = resolve(requested);
assert.ok((await stat(vault)).isDirectory());
const files = await listMarkdown(vault);
const markerTotals: Record<string, number> = {
  markdown: 0,
  "html-mark": 0,
  bbox: 0,
  "magic-pen": 0,
};
const diagnostics: Array<Record<string, unknown>> = [];
let maxMs = 0;
let maxPath = "";
let totalMs = 0;
let maxBytes = 0;
let maxBytesPath = "";

for (const absolutePath of files) {
  const bytes = await readFile(absolutePath);
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  const started = performance.now();
  const scan = scanMarkers(text);
  const elapsed = performance.now() - started;
  const path = relative(vault, absolutePath).split(sep).join("/").normalize("NFC");
  totalMs += elapsed;
  if (elapsed > maxMs) {
    maxMs = elapsed;
    maxPath = path;
  }
  if (bytes.length > maxBytes) {
    maxBytes = bytes.length;
    maxBytesPath = path;
  }
  for (const marker of scan.markers) markerTotals[marker.kind] += 1;
  for (const diagnostic of scan.diagnostics) {
    diagnostics.push({ file: path, ...diagnostic });
  }
}

process.stdout.write(
  `${JSON.stringify(
    {
      passed: diagnostics.length === 0,
      vault,
      markdownFiles: files.length,
      markerTotals,
      diagnostics,
      performanceMs: {
        total: Number(totalMs.toFixed(3)),
        average: Number((totalMs / Math.max(files.length, 1)).toFixed(3)),
        max: Number(maxMs.toFixed(3)),
        maxPath,
      },
      largestFile: { bytes: maxBytes, path: maxBytesPath },
    },
    null,
    2,
  )}\n`,
);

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
