import assert from "node:assert/strict";
import test from "node:test";
import {
  removeManagedBlock,
  upsertManagedBlock,
} from "../packages/cli/src/agent-install";

const block = [
  "<!-- blankmark-agent:start -->",
  "Blankmark rules",
  "<!-- blankmark-agent:end -->",
  "",
].join("\n");

test("adds and updates only the managed AGENTS block", () => {
  const original = "# Existing rules\n\nKeep this.\n";
  const installed = upsertManagedBlock(original, block);
  assert.match(installed, /# Existing rules/);
  assert.match(installed, /Blankmark rules/);
  const updated = upsertManagedBlock(
    installed,
    block.replace("Blankmark rules", "Updated rules"),
  );
  assert.match(updated, /Updated rules/);
  assert.doesNotMatch(updated, /Blankmark rules/);
  assert.equal((updated.match(/blankmark-agent:start/g) ?? []).length, 1);
});

test("removes only the managed AGENTS block", () => {
  const source = `Before\n\n${block}\nAfter\n`;
  const output = removeManagedBlock(source);
  assert.match(output, /Before/);
  assert.match(output, /After/);
  assert.doesNotMatch(output, /blankmark-agent/);
});
