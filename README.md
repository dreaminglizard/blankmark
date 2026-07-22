# Blankmark

[한국어](README.ko.md)

Blankmark turns marked answers into layout-preserving recall blanks in Obsidian. It combines the blank-mode button, marker authoring, per-note state, desktop and mobile behavior, and an optional agent-safe CLI in one standalone plugin.

## What it does

- Keeps a compact, fixed **Blank · ON/OFF** control on the active Markdown pane.
- Works in Reading view, Live Preview, and Source mode on desktop and mobile.
- Conceals answer content without collapsing its width, line wrapping, tables, or math layout.
- Keeps ordinary text editable on the active line; math blanks stay concealed until blank mode is turned off.
- Supports Markdown `==answer==`, HTML `<mark>answer</mark>`, MathJax `\bbox[color]{answer}`, and legacy `.magic-pen` spans.
- Uses one **Highlighter color** setting for every supported marker. Existing inline colors are preserved in the note but displayed with the selected color inside Blankmark; new `\bbox` markers use it in their syntax too.
- Adds one marker menu and six commands for the command palette and user-defined hotkeys.
- Uses natural Korean or English automatically, with a manual language override.

Blankmark has no default hotkeys. Assign the commands you want in **Settings → Hotkeys** so they never collide with operating-system shortcuts.

## Marker menu

The highlighter button appears while editing.

- **Smart highlighter** chooses Markdown for ordinary text and `\bbox` inside math. A selected sentence may include its trailing line break; the line break stays outside the marker.
- **Markdown ==** wraps or unwraps a one-line selection.
- **HTML mark** writes a theme-compatible plain `<mark>` wrapper.
- **Math \bbox** preserves `$…$` or `$$…$$` delimiters and wraps only their content.
- **Remove marker** unwraps any supported marker.

Change **Settings → Blankmark → Highlighter color** once to recolor Markdown, HTML, legacy, and math highlights together in Reading view and the editor. The same setting contains seven built-in presets and your own saved presets: choose any color, press **+** to save it, or select a saved custom swatch and press the trash button to remove it.

With no selection, a marker pair is inserted and the caret is placed inside it. Properties, code fences, inline code, HTML comments, unsafe partial selections, and overlapping multicursors are rejected without changing the note. Each successful editor action is one undo transaction.

## State and privacy

Blank mode is stored outside Markdown in `.blankmark/state/v1/`. Only notes that are On have a small state entry. This keeps note properties clean while allowing the same state to sync with the vault.

Blankmark is offline-only. The plugin does not use networking, telemetry, dynamic evaluation, system commands, Developer Tools, or files outside the vault.

## Installation

### Community Plugins

After Blankmark is accepted into the Obsidian community directory, install and enable it from **Settings → Community plugins**.

### Manual beta installation

Download `main.js`, `manifest.json`, and `styles.css` from the matching GitHub release and place them in:

```text
<vault>/.obsidian/plugins/blankmark/
```

Reload Obsidian, then enable **Blankmark**. Do not mix files from different versions.

## Optional CLI and Codex skill

The Obsidian plugin is fully standalone. The optional `blankmark-cli` package exists for local tools and AI agents that already have access to a vault. Until the package is published to npm, download `blankmark-cli-0.9.0.tgz` from the matching GitHub release.

```sh
npm install --global ./blankmark-cli-0.9.0.tgz
blankmark agent install --vault "/path/to/vault"
blankmark doctor --vault "/path/to/vault" --json
```

The CLI only works with explicitly registered vaults. Mutations are previews by default and require `--apply` plus the previously inspected content hash or state. The agent installer adds a managed Blankmark skill and a bounded section in the vault's `AGENTS.md`; uninstall removes only that managed content.

See [the CLI guide](packages/cli/README.md) for the full workflow.

## Development

Requires Node.js 20 or later.

```sh
npm ci
npm run check
```

`npm run check` type-checks, lints, tests, builds both deliverables, audits runtime capabilities, and verifies release metadata.

## Compatibility and update durability

Blankmark uses Obsidian's documented plugin, editor-extension, post-processor, settings, vault-adapter, menu, and workspace event APIs. A small, plugin-owned `styles.css` handles presentation. Marker rendering requires narrowly scoped DOM annotations because MathJax and rendered Markdown expose their output as DOM; those annotations are confined to the active Markdown pane and covered by compatibility tests.

## License

[MIT](LICENSE)
