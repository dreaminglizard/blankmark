import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import {
  normalizeNotePath,
  parseNoteState,
  serializeNoteState,
  stateEntryPath,
} from "../packages/core/src/state";

test("normalizes Unicode note paths and derives a SHA-256 state filename", async () => {
  const path = normalizeNotePath("폴더\\노트.md");
  assert.equal(path, "폴더/노트.md");
  const expected = createHash("sha256").update(path).digest("hex");
  assert.equal(await stateEntryPath(path), `.blankmark/state/v1/${expected}.json`);
});

test("round-trips a strict enabled note state", () => {
  const source = serializeNoteState("Folder/Note.md");
  assert.deepEqual(parseNoteState(source, "Folder/Note.md"), {
    schemaVersion: 1,
    path: "Folder/Note.md",
    enabled: true,
  });
  assert.equal(parseNoteState(source, "Other.md"), null);
  assert.equal(parseNoteState("{}"), null);
});

test("rejects paths that escape the vault", () => {
  assert.throws(() => normalizeNotePath("../outside.md"));
});
