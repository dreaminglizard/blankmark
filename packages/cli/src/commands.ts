import { performance } from "node:perf_hooks";
import {
  DEFAULT_MARKER_COLOR,
  normalizeMarkerColor,
} from "../../core/src/config";
import { scanMarkers } from "../../core/src/scanner";
import {
  buildTransform,
  type TransformCommand,
} from "../../core/src/transform";
import type { MarkerRange } from "../../core/src/types";
import {
  booleanFlag,
  flag,
  integerFlag,
  requiredFlag,
  type ParsedArgs,
} from "./args";
import {
  configPath,
  registerVault,
  resolveRegisteredVault,
  saveConfig,
} from "./config";
import {
  installAgentIntegration,
  uninstallAgentIntegration,
} from "./agent-install";
import {
  auditNoteState,
  readNoteState,
  writeNoteState,
} from "./note-state";
import { CliError, success, type CliEnvelope } from "./protocol";
import {
  atomicReplaceMarkdown,
  contentPreview,
  ensureStateDirectories,
  listMarkdownFiles,
  loadMarkdown,
  offsetPosition,
  sha256Text,
} from "./vault-files";

export async function execute(args: ParsedArgs): Promise<CliEnvelope> {
  const [first, second] = args.positionals;
  if (first === "vault" && second === "add") return vaultAdd(args);
  if (first === "doctor") return doctor(args);
  if (first === "inspect") return inspect(args);
  if (first === "audit") return audit(args);
  if (first === "mark") return mark(args);
  if (first === "unmark") return unmark(args);
  if (first === "state") return state(args, second);
  if (first === "agent" && second === "install") return agentInstall(args);
  if (first === "agent" && second === "uninstall") return agentUninstall(args);
  throw new CliError("invalid-arguments", "Unknown or incomplete Blankmark command.");
}

async function vaultAdd(args: ParsedArgs): Promise<CliEnvelope> {
  const requested = requiredFlag(args, "vault");
  const apply = booleanFlag(args, "apply");
  const registered = await registerVault(requested);
  if (apply) {
    await ensureStateDirectories(registered.vault);
    if (registered.changed) await saveConfig(registered.config);
  }
  return success(
    "vault add",
    {
      vault: registered.vault,
      changed: registered.changed,
      configPath: configPath(),
      action: registered.changed ? "register" : "none",
    },
    apply && registered.changed,
  );
}

async function doctor(args: ParsedArgs): Promise<CliEnvelope> {
  const { config, vault } = await resolveRegisteredVault(flag(args, "vault"));
  const stateAudit = await auditNoteState(vault);
  return success("doctor", {
    vault,
    registeredVaults: config.vaults,
    configPath: configPath(),
    state: stateAudit,
    healthy:
      stateAudit.corrupt.length === 0 &&
      stateAudit.orphaned.length === 0 &&
      stateAudit.unexpected.length === 0,
  });
}

async function inspect(args: ParsedArgs): Promise<CliEnvelope> {
  const { vault } = await resolveRegisteredVault(flag(args, "vault"));
  const file = await loadMarkdown(vault, requiredFlag(args, "file"));
  const scan = scanMarkers(file.text);
  const noteState = await readNoteState(vault, file.relativePath);
  return success("inspect", {
    vault,
    file: file.relativePath,
    sha256: file.sha256,
    bytes: file.bytes.length,
    blankMode: noteState.corrupt ? "invalid" : noteState.enabled ? "on" : "off",
    markers: scan.markers.map((marker) => describeMarker(file.text, marker)),
    diagnostics: scan.diagnostics.map((diagnostic) => ({
      code: diagnostic.code,
      from: diagnostic.from,
      to: diagnostic.to,
      start: offsetPosition(file.text, diagnostic.from),
      end: offsetPosition(file.text, diagnostic.to),
    })),
  });
}

async function audit(args: ParsedArgs): Promise<CliEnvelope> {
  const { vault } = await resolveRegisteredVault(flag(args, "vault"));
  const requestedPath = flag(args, "path") ?? ".";
  const paths = await listMarkdownFiles(vault, requestedPath);
  const totals: Record<string, number> = {
    markdown: 0,
    "html-mark": 0,
    bbox: 0,
    "magic-pen": 0,
  };
  const diagnostics: Array<Record<string, unknown>> = [];
  let totalMs = 0;
  let maxMs = 0;
  let maxPath = "";
  for (const path of paths) {
    const file = await loadMarkdown(vault, path);
    const started = performance.now();
    const scan = scanMarkers(file.text);
    const elapsed = performance.now() - started;
    totalMs += elapsed;
    if (elapsed > maxMs) {
      maxMs = elapsed;
      maxPath = file.relativePath;
    }
    for (const marker of scan.markers) totals[marker.kind] += 1;
    for (const diagnostic of scan.diagnostics) {
      diagnostics.push({
        file: file.relativePath,
        code: diagnostic.code,
        from: diagnostic.from,
        to: diagnostic.to,
      });
    }
  }
  return success("audit", {
    vault,
    path: requestedPath,
    markdownFiles: paths.length,
    markerTotals: totals,
    diagnostics,
    state: await auditNoteState(vault),
    performanceMs: {
      total: Number(totalMs.toFixed(3)),
      average: Number((totalMs / Math.max(paths.length, 1)).toFixed(3)),
      max: Number(maxMs.toFixed(3)),
      maxPath,
    },
  });
}

async function mark(args: ParsedArgs): Promise<CliEnvelope> {
  const { vault } = await resolveRegisteredVault(flag(args, "vault"));
  const file = await loadMarkdown(vault, requiredFlag(args, "file"));
  const kind = flag(args, "kind") ?? "smart";
  if (!isMarkCommand(kind)) {
    throw new CliError("invalid-arguments", "--kind must be smart, markdown, html, or bbox.");
  }
  const selection = resolveSelection(file.text, args);
  const markerColor = normalizeMarkerColor(
    flag(args, "color") ?? DEFAULT_MARKER_COLOR,
  );
  const result = buildTransform(
    file.text,
    [{ anchor: selection.from, head: selection.to }],
    kind,
    { markerColor },
  );
  if (!result.ok) {
    throw new CliError("unsafe-context", "The requested marker transform is not safe.", {
      transformCode: result.code,
      file: file.relativePath,
    });
  }
  return applyMarkdownChange("mark", args, file, result.output, result.changes);
}

async function unmark(args: ParsedArgs): Promise<CliEnvelope> {
  const { vault } = await resolveRegisteredVault(flag(args, "vault"));
  const file = await loadMarkdown(vault, requiredFlag(args, "file"));
  const markerId = requiredFlag(args, "marker-id");
  const marker = scanMarkers(file.text).markers.find(
    (candidate) => markerIdentifier(candidate) === markerId,
  );
  if (!marker) {
    throw new CliError("marker-not-found", "The marker ID does not exist in the inspected file.", {
      markerId,
      file: file.relativePath,
    });
  }
  const result = buildTransform(
    file.text,
    [{ anchor: marker.contentFrom, head: marker.contentFrom }],
    "remove",
  );
  if (!result.ok) {
    throw new CliError("unsafe-context", "The marker could not be removed safely.", {
      transformCode: result.code,
    });
  }
  return applyMarkdownChange("unmark", args, file, result.output, result.changes);
}

async function state(
  args: ParsedArgs,
  operation: string | undefined,
): Promise<CliEnvelope> {
  if (!operation || !["get", "on", "off", "toggle"].includes(operation)) {
    throw new CliError("invalid-arguments", "State operation must be get, on, off, or toggle.");
  }
  const { vault } = await resolveRegisteredVault(flag(args, "vault"));
  const file = await loadMarkdown(vault, requiredFlag(args, "file"));
  const current = await readNoteState(vault, file.relativePath);
  if (current.corrupt) {
    throw new CliError("invalid-state", "The note state entry is corrupt.", {
      file: file.relativePath,
    });
  }
  if (operation === "get") {
    return success("state get", {
      file: file.relativePath,
      state: current.enabled ? "on" : "off",
    });
  }
  const next = operation === "toggle" ? !current.enabled : operation === "on";
  const apply = booleanFlag(args, "apply");
  if (apply) {
    const expected = requiredFlag(args, "expect-state");
    if (expected !== "on" && expected !== "off") {
      throw new CliError("invalid-arguments", "--expect-state must be on or off.");
    }
    const expectedEnabled = expected === "on";
    const latest = await readNoteState(vault, file.relativePath);
    if (latest.corrupt || latest.enabled !== expectedEnabled) {
      throw new CliError("state-conflict", "Blank mode changed after it was inspected.", {
        expected,
        actual: latest.corrupt ? "invalid" : latest.enabled ? "on" : "off",
      });
    }
    await writeNoteState(vault, file.relativePath, next);
    const verified = await readNoteState(vault, file.relativePath);
    if (verified.corrupt || verified.enabled !== next) {
      throw new CliError("invalid-state", "The updated note state could not be verified.");
    }
  }
  return success(
    `state ${operation}`,
    {
      file: file.relativePath,
      before: current.enabled ? "on" : "off",
      after: next ? "on" : "off",
      requiredExpectation: current.enabled ? "on" : "off",
    },
    apply,
  );
}

async function agentInstall(args: ParsedArgs): Promise<CliEnvelope> {
  const apply = booleanFlag(args, "apply");
  const registration = await registerVault(requiredFlag(args, "vault"));
  const plan = await installAgentIntegration(registration.vault, apply);
  if (apply) {
    await ensureStateDirectories(registration.vault);
    if (registration.changed) await saveConfig(registration.config);
  }
  return success(
    "agent install",
    {
      vault: registration.vault,
      registeredVault: registration.changed,
      ...plan,
    },
    apply && (registration.changed || plan.actions.length > 0),
  );
}

async function agentUninstall(args: ParsedArgs): Promise<CliEnvelope> {
  const apply = booleanFlag(args, "apply");
  const { vault } = await resolveRegisteredVault(flag(args, "vault"));
  const plan = await uninstallAgentIntegration(vault, apply);
  return success("agent uninstall", { vault, ...plan }, apply && plan.actions.length > 0);
}

async function applyMarkdownChange(
  command: "mark" | "unmark",
  args: ParsedArgs,
  file: Awaited<ReturnType<typeof loadMarkdown>>,
  output: string,
  changes: Array<{ from: number; to: number; insert: string }>,
): Promise<CliEnvelope> {
  const apply = booleanFlag(args, "apply");
  const nextSha256 = sha256Text(output);
  if (apply) {
    const expected = requiredFlag(args, "expect-sha256");
    if (expected !== file.sha256) {
      throw new CliError("content-conflict", "--expect-sha256 does not match the current note.", {
        expectedSha256: expected,
        actualSha256: file.sha256,
      });
    }
    await atomicReplaceMarkdown(file, output, expected);
  }
  return success(
    command,
    {
      file: file.relativePath,
      beforeSha256: file.sha256,
      afterSha256: nextSha256,
      requiredExpectation: file.sha256,
      changes: changes.map((change) => ({
        from: change.from,
        to: change.to,
        before: contentPreview(file.text, change.from, change.to),
        after: contentPreview(change.insert, 0, change.insert.length),
      })),
    },
    apply,
  );
}

function resolveSelection(
  text: string,
  args: ParsedArgs,
): { from: number; to: number } {
  const from = integerFlag(args, "from");
  const to = integerFlag(args, "to");
  if (from !== undefined) {
    const end = to ?? from;
    if (from > text.length || end > text.length) {
      throw new CliError("invalid-arguments", "Selection offsets exceed the note length.");
    }
    return { from, to: end };
  }
  const exactText = flag(args, "text");
  if (exactText === undefined) {
    throw new CliError("invalid-arguments", "Pass --from/--to or --text.");
  }
  const matches: number[] = [];
  let cursor = 0;
  while (cursor <= text.length) {
    const found = text.indexOf(exactText, cursor);
    if (found < 0) break;
    matches.push(found);
    cursor = found + Math.max(exactText.length, 1);
  }
  const occurrence = integerFlag(args, "occurrence");
  if (matches.length === 0) {
    throw new CliError("file-not-found", "The exact text was not found in the note.");
  }
  if (occurrence === undefined && matches.length !== 1) {
    throw new CliError("ambiguous-text", "The exact text occurs more than once.", {
      matches: matches.length,
    });
  }
  const index = occurrence === undefined ? 0 : occurrence - 1;
  if (index < 0 || index >= matches.length) {
    throw new CliError("invalid-arguments", "--occurrence is outside the available matches.", {
      matches: matches.length,
    });
  }
  const start = matches[index]!;
  return { from: start, to: start + exactText.length };
}

function describeMarker(text: string, marker: MarkerRange): Record<string, unknown> {
  return {
    id: markerIdentifier(marker),
    kind: marker.kind,
    from: marker.from,
    to: marker.to,
    contentFrom: marker.contentFrom,
    contentTo: marker.contentTo,
    start: offsetPosition(text, marker.from),
    end: offsetPosition(text, marker.to),
    preview: contentPreview(text, marker.contentFrom, marker.contentTo),
  };
}

function markerIdentifier(marker: MarkerRange): string {
  return `${marker.kind}:${marker.from}:${marker.to}`;
}

function isMarkCommand(value: string): value is Exclude<TransformCommand, "remove"> {
  return value === "smart" || value === "markdown" || value === "html" || value === "bbox";
}
