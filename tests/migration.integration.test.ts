import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { parseNoteState, stateEntryPath } from "../packages/core/src/state";

test("frontmatter migration imports ON state and preserves note bytes apart from one property line", async () => {
  const root = await mkdtemp(join(tmpdir(), "blankmark-migration-한글-"));
  const vault = join(root, "볼트");
  const backup = join(root, "백업");
  await mkdir(join(vault, "Notes"), { recursive: true });
  await mkdir(join(backup, "Notes"), { recursive: true });

  const on = Buffer.from(
    "\uFEFF---\r\ntitle: 시험\r\n회상모드: true\r\ntags: [수학]\r\n---\r\n정답은 ==42==이다.\r\n",
    "utf8",
  );
  const off = Buffer.from(
    "---\n회상모드: false\ncustom: keep\n---\n본문\n",
    "utf8",
  );
  await writeFile(join(vault, "Notes", "켜짐.md"), on);
  await writeFile(join(vault, "Notes", "꺼짐.md"), off);
  await writeFile(join(backup, "Notes", "켜짐.md"), on);
  await writeFile(join(backup, "Notes", "꺼짐.md"), off);

  const preview = runMigration(vault, backup, false);
  assert.equal(preview.status, 0, preview.stderr);
  assert.deepEqual(await readFile(join(vault, "Notes", "켜짐.md")), on);

  const applied = runMigration(vault, backup, true);
  assert.equal(applied.status, 0, applied.stderr);
  const onAfter = await readFile(join(vault, "Notes", "켜짐.md"));
  const offAfter = await readFile(join(vault, "Notes", "꺼짐.md"));
  assert.ok(onAfter.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf])));
  assert.equal(
    onAfter.toString("utf8"),
    "\uFEFF---\r\ntitle: 시험\r\ntags: [수학]\r\n---\r\n정답은 ==42==이다.\r\n",
  );
  assert.equal(offAfter.toString("utf8"), "---\ncustom: keep\n---\n본문\n");

  const relativePath = "Notes/켜짐.md";
  const entry = join(vault, ...(await stateEntryPath(relativePath)).split("/"));
  assert.ok(parseNoteState(await readFile(entry, "utf8"), relativePath));
});

function runMigration(
  vault: string,
  backup: string,
  apply: boolean,
): { status: number | null; stdout: string; stderr: string } {
  const tsx = join(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs");
  const script = join(process.cwd(), "scripts", "migrate-frontmatter-state.ts");
  const args = [
    tsx,
    script,
    "--vault",
    vault,
    "--backup",
    backup,
    "--expected-count",
    "2",
  ];
  if (apply) args.push("--apply");
  const result = spawnSync(process.execPath, args, {
    cwd: process.cwd(),
    encoding: "utf8",
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}
