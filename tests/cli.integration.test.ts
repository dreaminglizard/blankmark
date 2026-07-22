import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "../packages/cli/src/args";
import { execute } from "../packages/cli/src/commands";
import { CliError } from "../packages/cli/src/protocol";

test("CLI previews, applies and verifies marker, state and agent operations", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "blankmark-test-"));
  const vault = join(root, "한글 볼트");
  const note = join(vault, "노트.md");
  const agentHome = join(root, "agent-home");
  const previousConfig = process.env.BLANKMARK_CONFIG_HOME;
  const previousAgentHome = process.env.BLANKMARK_AGENT_HOME;
  process.env.BLANKMARK_CONFIG_HOME = join(root, "config");
  process.env.BLANKMARK_AGENT_HOME = agentHome;
  await mkdir(vault, { recursive: true });
  await writeFile(note, Buffer.from("\uFEFF첫 줄 answer\r\n둘째 줄\r\n", "utf8"));
  t.after(async () => {
    if (previousConfig === undefined) delete process.env.BLANKMARK_CONFIG_HOME;
    else process.env.BLANKMARK_CONFIG_HOME = previousConfig;
    if (previousAgentHome === undefined) delete process.env.BLANKMARK_AGENT_HOME;
    else process.env.BLANKMARK_AGENT_HOME = previousAgentHome;
    await rm(root, { recursive: true, force: true });
  });

  const add = await execute(
    parseArgs(["vault", "add", "--vault", vault, "--apply", "--json"]),
  );
  assert.equal(add.applied, true);

  const preview = await execute(
    parseArgs([
      "mark",
      "--vault",
      vault,
      "--file",
      "노트.md",
      "--kind",
      "smart",
      "--text",
      "answer",
      "--json",
    ]),
  );
  assert.equal(preview.applied, false);
  const previewData = preview.data as {
    requiredExpectation: string;
    changes: Array<{ after: string }>;
  };
  assert.equal(previewData.changes[0]?.after, "==answer==");

  const applied = await execute(
    parseArgs([
      "mark",
      "--vault",
      vault,
      "--file",
      "노트.md",
      "--kind",
      "smart",
      "--text",
      "answer",
      "--apply",
      "--expect-sha256",
      previewData.requiredExpectation,
      "--json",
    ]),
  );
  assert.equal(applied.applied, true);
  const bytes = await readFile(note);
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  const content = bytes.toString("utf8");
  assert.match(content, /==answer==\r\n둘째 줄\r\n/);

  const inspected = await execute(
    parseArgs(["inspect", "--vault", vault, "--file", "노트.md", "--json"]),
  );
  const inspectData = inspected.data as {
    markers: Array<{ id: string }>;
    blankMode: string;
  };
  assert.equal(inspectData.markers.length, 1);
  assert.equal(inspectData.blankMode, "off");

  const statePreview = await execute(
    parseArgs(["state", "on", "--vault", vault, "--file", "노트.md", "--json"]),
  );
  assert.equal((statePreview.data as { requiredExpectation: string }).requiredExpectation, "off");
  const stateApplied = await execute(
    parseArgs([
      "state",
      "on",
      "--vault",
      vault,
      "--file",
      "노트.md",
      "--apply",
      "--expect-state",
      "off",
      "--json",
    ]),
  );
  assert.equal(stateApplied.applied, true);

  const agent = await execute(
    parseArgs(["agent", "install", "--vault", vault, "--apply", "--json"]),
  );
  assert.equal(agent.applied, true);
  assert.match(
    await readFile(join(agentHome, ".agents", "skills", "blankmark", "SKILL.md"), "utf8"),
    /blankmark-managed-v1/,
  );
  assert.match(await readFile(join(vault, "AGENTS.md"), "utf8"), /blankmark-agent:start/);

  const removed = await execute(
    parseArgs(["agent", "uninstall", "--vault", vault, "--apply", "--json"]),
  );
  assert.equal(removed.applied, true);
});

test("CLI refuses stale content hashes", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "blankmark-conflict-"));
  const vault = join(root, "vault");
  const note = join(vault, "Note.md");
  const previousConfig = process.env.BLANKMARK_CONFIG_HOME;
  process.env.BLANKMARK_CONFIG_HOME = join(root, "config");
  await mkdir(vault, { recursive: true });
  await writeFile(note, "answer\n", "utf8");
  t.after(async () => {
    if (previousConfig === undefined) delete process.env.BLANKMARK_CONFIG_HOME;
    else process.env.BLANKMARK_CONFIG_HOME = previousConfig;
    await rm(root, { recursive: true, force: true });
  });
  await execute(parseArgs(["vault", "add", "--vault", vault, "--apply"]));
  const preview = await execute(
    parseArgs(["mark", "--vault", vault, "--file", "Note.md", "--text", "answer"]),
  );
  const expected = (preview.data as { requiredExpectation: string }).requiredExpectation;
  await writeFile(note, "changed answer\n", "utf8");
  await assert.rejects(
    () =>
      execute(
        parseArgs([
          "mark",
          "--vault",
          vault,
          "--file",
          "Note.md",
          "--text",
          "answer",
          "--apply",
          "--expect-sha256",
          expected,
        ]),
      ),
    (error: unknown) => error instanceof CliError && error.code === "content-conflict",
  );
});
