import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const version = process.argv[2];
assert.ok(version, "Usage: npm run version:bump -- <major.minor.patch>");
assert.match(version, /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/);
const root = process.cwd();

const rootPackage = await json<Record<string, unknown>>("package.json");
const cliPackage = await json<Record<string, unknown>>("packages/cli/package.json");
const manifest = await json<Record<string, unknown>>("manifest.json");
const versions = await json<Record<string, string>>("versions.json");
const lock = await json<{
  version: string;
  packages: Record<string, Record<string, unknown>>;
}>("package-lock.json");
const minAppVersion = String(manifest.minAppVersion);

rootPackage.version = version;
cliPackage.version = version;
manifest.version = version;
versions[version] = minAppVersion;
lock.version = version;
if (lock.packages[""]) lock.packages[""]!.version = version;

await writeJson("package.json", rootPackage);
await writeJson("packages/cli/package.json", cliPackage);
await writeJson("manifest.json", manifest);
await writeJson("versions.json", versions);
await writeJson("package-lock.json", lock);

const cliPath = join(root, "packages/cli/src/cli.ts");
const cliSource = await readFile(cliPath, "utf8");
assert.match(cliSource, /const VERSION = ["'][^"']+["'];/);
await writeFile(
  cliPath,
  cliSource.replace(/const VERSION = ["'][^"']+["'];/, `const VERSION = "${version}";`),
  "utf8",
);

for (const documentationPath of [
  "README.md",
  "README.ko.md",
  "packages/cli/README.md",
]) {
  const path = join(root, documentationPath);
  const source = await readFile(path, "utf8");
  assert.match(
    source,
    /blankmark-cli-\d+\.\d+\.\d+\.tgz/,
    `${documentationPath} does not reference the release CLI archive.`,
  );
  await writeFile(
    path,
    source.replace(
      /blankmark-cli-\d+\.\d+\.\d+\.tgz/g,
      `blankmark-cli-${version}.tgz`,
    ),
    "utf8",
  );
}
process.stdout.write(`Blankmark version updated to ${version}.\n`);

async function json<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(join(root, path), "utf8")) as T;
}

async function writeJson(path: string, value: unknown): Promise<void> {
  await writeFile(join(root, path), `${JSON.stringify(value, null, 2)}\n`, "utf8");
}
