import { mkdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { homedir, platform } from "node:os";
import { dirname, join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { CliError } from "./protocol";

export type CliLanguage = "auto" | "ko" | "en";

export interface CliConfig {
  schemaVersion: 1;
  language: CliLanguage;
  vaults: string[];
}

const DEFAULT_CONFIG: CliConfig = {
  schemaVersion: 1,
  language: "auto",
  vaults: [],
};

export function configPath(): string {
  if (process.env.BLANKMARK_CONFIG_HOME) {
    return join(process.env.BLANKMARK_CONFIG_HOME, "config.json");
  }
  if (platform() === "win32") {
    return join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), "Blankmark", "config.json");
  }
  if (platform() === "darwin") {
    return join(homedir(), "Library", "Application Support", "Blankmark", "config.json");
  }
  return join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "blankmark", "config.json");
}

export async function loadConfig(): Promise<CliConfig> {
  try {
    const parsed = JSON.parse(await readFile(configPath(), "utf8")) as Partial<CliConfig>;
    if (parsed.schemaVersion !== 1 || !Array.isArray(parsed.vaults)) {
      throw new Error("Unsupported config schema.");
    }
    const language = parsed.language;
    return {
      schemaVersion: 1,
      language:
        language === "ko" || language === "en" || language === "auto"
          ? language
          : "auto",
      vaults: parsed.vaults.filter(
        (value): value is string => typeof value === "string",
      ),
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { ...DEFAULT_CONFIG, vaults: [] };
    }
    throw new CliError("invalid-state", "Blankmark CLI configuration is invalid.", {
      path: configPath(),
    });
  }
}

export async function saveConfig(config: CliConfig): Promise<void> {
  const target = configPath();
  await mkdir(dirname(target), { recursive: true });
  await atomicWrite(target, `${JSON.stringify(config, null, 2)}\n`);
}

export async function canonicalDirectory(path: string): Promise<string> {
  try {
    return await realpath(resolve(path));
  } catch {
    throw new CliError("vault-not-found", "The vault directory does not exist.", {
      path,
    });
  }
}

export function samePath(left: string, right: string): boolean {
  return platform() === "win32"
    ? left.toLocaleLowerCase("en-US") === right.toLocaleLowerCase("en-US")
    : left === right;
}

export async function registerVault(path: string): Promise<{
  config: CliConfig;
  vault: string;
  changed: boolean;
}> {
  const vault = await canonicalDirectory(path);
  const config = await loadConfig();
  const changed = !config.vaults.some((entry) => samePath(entry, vault));
  if (changed) config.vaults.push(vault);
  return { config, vault, changed };
}

export async function resolveRegisteredVault(
  requested?: string,
): Promise<{ config: CliConfig; vault: string }> {
  const config = await loadConfig();
  if (!requested) {
    if (config.vaults.length !== 1) {
      throw new CliError(
        "invalid-arguments",
        "Pass --vault when zero or multiple vaults are registered.",
        { registeredVaults: config.vaults },
      );
    }
    return { config, vault: config.vaults[0]! };
  }
  const vault = await canonicalDirectory(requested);
  if (!config.vaults.some((entry) => samePath(entry, vault))) {
    throw new CliError(
      "vault-not-registered",
      "Register this vault with `blankmark vault add --vault <path> --apply` first.",
      { vault },
    );
  }
  return { config, vault };
}

async function atomicWrite(target: string, content: string): Promise<void> {
  const temporary = join(
    dirname(target),
    `.${randomUUID()}.${target.split(/[\\/]/).at(-1) ?? "blankmark"}.tmp`,
  );
  try {
    await writeFile(temporary, content, { encoding: "utf8", flag: "wx" });
    await rename(temporary, target);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}
