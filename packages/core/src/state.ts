export const STATE_SCHEMA_VERSION = 1;
export const STATE_ROOT = ".blankmark/state/v1";

export interface BlankmarkNoteState {
  schemaVersion: 1;
  path: string;
  enabled: true;
}

export function normalizeNotePath(value: string): string {
  const segments = value
    .replace(/\\/g, "/")
    .normalize("NFC")
    .split("/")
    .filter((segment) => segment.length > 0 && segment !== ".");
  if (segments.some((segment) => segment === "..")) {
    throw new Error("Note path must remain inside the vault.");
  }
  return segments.join("/");
}

export async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export async function stateEntryPath(notePath: string): Promise<string> {
  const normalized = normalizeNotePath(notePath);
  return `${STATE_ROOT}/${await sha256Hex(normalized)}.json`;
}

export function serializeNoteState(notePath: string): string {
  const state: BlankmarkNoteState = {
    schemaVersion: STATE_SCHEMA_VERSION,
    path: normalizeNotePath(notePath),
    enabled: true,
  };
  return `${JSON.stringify(state, null, 2)}\n`;
}

export function parseNoteState(
  source: string,
  expectedPath?: string,
): BlankmarkNoteState | null {
  try {
    const parsed = JSON.parse(source) as Partial<BlankmarkNoteState>;
    if (
      parsed.schemaVersion !== STATE_SCHEMA_VERSION ||
      parsed.enabled !== true ||
      typeof parsed.path !== "string"
    ) {
      return null;
    }
    const path = normalizeNotePath(parsed.path);
    if (expectedPath !== undefined && path !== normalizeNotePath(expectedPath)) {
      return null;
    }
    return { schemaVersion: STATE_SCHEMA_VERSION, path, enabled: true };
  } catch {
    return null;
  }
}

export function isStateEntryFilename(name: string): boolean {
  return /^[0-9a-f]{64}\.json$/.test(name);
}
