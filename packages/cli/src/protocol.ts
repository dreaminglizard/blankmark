export type CliErrorCode =
  | "invalid-arguments"
  | "vault-not-registered"
  | "vault-not-found"
  | "file-not-found"
  | "path-outside-vault"
  | "path-not-allowed"
  | "not-markdown"
  | "invalid-utf8"
  | "content-conflict"
  | "state-conflict"
  | "unsafe-context"
  | "marker-not-found"
  | "ambiguous-text"
  | "invalid-state"
  | "install-conflict"
  | "internal-error";

const EXIT_CODES: Record<CliErrorCode, number> = {
  "invalid-arguments": 2,
  "vault-not-registered": 2,
  "vault-not-found": 4,
  "file-not-found": 4,
  "path-outside-vault": 5,
  "path-not-allowed": 5,
  "not-markdown": 5,
  "invalid-utf8": 5,
  "content-conflict": 3,
  "state-conflict": 3,
  "unsafe-context": 5,
  "marker-not-found": 4,
  "ambiguous-text": 2,
  "invalid-state": 5,
  "install-conflict": 3,
  "internal-error": 10,
};

export class CliError extends Error {
  readonly exitCode: number;

  constructor(
    readonly code: CliErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "CliError";
    this.exitCode = EXIT_CODES[code];
  }
}

export interface CliEnvelope<T = unknown> {
  ok: true;
  command: string;
  applied: boolean;
  data: T;
}

export interface CliErrorEnvelope {
  ok: false;
  error: {
    code: CliErrorCode;
    message: string;
    details?: Record<string, unknown>;
  };
}

export function success<T>(
  command: string,
  data: T,
  applied = false,
): CliEnvelope<T> {
  return { ok: true, command, applied, data };
}

export function failure(error: unknown): { envelope: CliErrorEnvelope; exitCode: number } {
  if (error instanceof CliError) {
    return {
      envelope: {
        ok: false,
        error: {
          code: error.code,
          message: error.message,
          ...(error.details ? { details: error.details } : {}),
        },
      },
      exitCode: error.exitCode,
    };
  }
  const message = error instanceof Error ? error.message : String(error);
  return {
    envelope: {
      ok: false,
      error: { code: "internal-error", message },
    },
    exitCode: EXIT_CODES["internal-error"],
  };
}
