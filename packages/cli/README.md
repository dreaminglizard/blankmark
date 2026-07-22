# blankmark-cli

Optional local CLI for [Blankmark](https://github.com/dreaminglizard/blankmark). It lets scripts and AI agents inspect and edit recall markers without bypassing vault boundaries or concurrency checks.

The Obsidian plugin does not require this package.

## Install

Until `blankmark-cli` is published to npm, download `blankmark-cli-0.9.0.tgz` from the matching Blankmark GitHub release.

```sh
npm install --global ./blankmark-cli-0.9.0.tgz
blankmark vault add --vault "/path/to/vault" --apply
blankmark doctor --vault "/path/to/vault" --json
```

## Safe mutation workflow

1. Inspect the note or state.
2. Run the desired mutation without `--apply`.
3. Review its exact preview.
4. Repeat with `--apply` and the returned `--expect-sha256` or `--expect-state` value.
5. Inspect again.

```sh
blankmark inspect --vault "/path/to/vault" --file "Notes/example.md" --json
blankmark mark --vault "/path/to/vault" --file "Notes/example.md" --kind smart --text "answer" --json
blankmark mark --vault "/path/to/vault" --file "Notes/example.md" --kind smart --text "answer" --apply --expect-sha256 "<hash>" --json
```

Use `blankmark help --lang ko` for Korean help or `blankmark help --lang en` for English help.

## Agent integration

```sh
blankmark agent install --vault "/path/to/vault" --apply
blankmark agent uninstall --vault "/path/to/vault" --apply
```

Installation creates or updates only managed Blankmark content: a global Codex-compatible skill and a marked block in the vault's `AGENTS.md`. Uninstall preserves all unrelated instructions.

## Security model

- Explicit vault allowlist.
- Canonical path boundary checks and Markdown-only writes.
- Hidden and application directories are rejected.
- UTF-8 validation, BOM and newline preservation, same-directory atomic replacement.
- Preview-first writes with an expected SHA-256 or state.
- Stable JSON envelopes and error codes under `--json`.
- No networking, telemetry, dynamic evaluation, or system commands.

License: [MIT](LICENSE)
