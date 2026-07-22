---
name: blankmark
description: Use when working with recall blanks or markers in a local Obsidian vault, including Markdown ==, HTML mark, Math \bbox, legacy magic-pen, Blankmark audits, and per-note blank mode.
---

<!-- blankmark-managed-v1 -->

# Blankmark

Use the `blankmark` CLI for Blankmark-specific inspection and edits. Do not edit `.blankmark/state` or marker wrappers by hand when the CLI supports the requested operation.

## Safety workflow

1. Work only in a vault the user has registered.
2. Run `blankmark doctor --vault "<vault>" --json`.
3. Run `blankmark inspect --vault "<vault>" --file "<relative-note.md>" --json`.
4. Preview the requested change without `--apply`.
5. Check the returned change and current SHA-256.
6. Apply only the requested change with `--apply --expect-sha256 "<sha256>"`, or `--expect-state on|off` for state changes.
7. Inspect or audit again and report the verification result.

## Commands

- Inspect: `blankmark inspect --vault "<vault>" --file "<note.md>" --json`
- Audit: `blankmark audit --vault "<vault>" --path "<folder>" --json`
- Smart mark by exact text: `blankmark mark --vault "<vault>" --file "<note.md>" --kind smart --text "<text>" --occurrence 1 --json`
- Smart mark by UTF-16 offsets: `blankmark mark --vault "<vault>" --file "<note.md>" --kind smart --from <offset> --to <offset> --json`
- Remove: `blankmark unmark --vault "<vault>" --file "<note.md>" --marker-id "<id>" --json`
- State: `blankmark state get|on|off|toggle --vault "<vault>" --file "<note.md>" --json`

A mutation preview returns the expected file hash or state. Repeat the same command with the required expectation and `--apply`.

## Boundaries

- Do not register a new vault, install integrations, or change Blankmark settings unless the user asks.
- Do not modify files outside the named note or folder.
- Do not use Blankmark for ordinary Markdown edits that do not involve recall markers or blank mode.
- If the CLI reports a conflict, inspect again. Never bypass the expectation check.
- If the CLI rejects a protected context, explain the reason instead of applying a manual workaround.
