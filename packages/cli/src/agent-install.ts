import { randomUUID } from "node:crypto";
import {
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CliError } from "./protocol";

const START = "<!-- blankmark-agent:start -->";
const END = "<!-- blankmark-agent:end -->";
const SKILL_MARKER = "<!-- blankmark-managed-v1 -->";

export interface AgentInstallPlan {
  skillPath: string;
  agentsPath: string;
  actions: string[];
}

export async function installAgentIntegration(
  vault: string,
  apply: boolean,
): Promise<AgentInstallPlan> {
  const { skill, agentsBlock } = await readAssets();
  const skillPath = join(agentHome(), ".agents", "skills", "blankmark", "SKILL.md");
  const agentsPath = join(vault, "AGENTS.md");
  const actions: string[] = [];

  const existingSkill = await readOptional(skillPath);
  if (existingSkill !== null && !existingSkill.includes(SKILL_MARKER)) {
    throw new CliError(
      "install-conflict",
      "A non-Blankmark skill already exists at the target path.",
      { path: skillPath },
    );
  }
  if (existingSkill !== skill) actions.push(existingSkill === null ? "create-skill" : "update-skill");

  const existingAgents = await readOptional(agentsPath);
  const nextAgents = upsertManagedBlock(existingAgents ?? "", agentsBlock);
  if (existingAgents !== nextAgents) {
    actions.push(existingAgents === null ? "create-agents" : "update-agents");
  }

  if (apply) {
    if (existingSkill !== skill) await atomicWrite(skillPath, skill);
    if (existingAgents !== nextAgents) await atomicWrite(agentsPath, nextAgents);
  }
  return { skillPath, agentsPath, actions };
}

export async function uninstallAgentIntegration(
  vault: string,
  apply: boolean,
): Promise<AgentInstallPlan> {
  const skillPath = join(agentHome(), ".agents", "skills", "blankmark", "SKILL.md");
  const agentsPath = join(vault, "AGENTS.md");
  const actions: string[] = [];
  const existingSkill = await readOptional(skillPath);
  const existingAgents = await readOptional(agentsPath);

  if (existingSkill?.includes(SKILL_MARKER)) actions.push("remove-skill");
  const nextAgents = existingAgents === null ? null : removeManagedBlock(existingAgents);
  if (existingAgents !== null && existingAgents !== nextAgents) actions.push("update-agents");

  if (apply) {
    if (existingSkill?.includes(SKILL_MARKER)) {
      await rm(dirname(skillPath), { recursive: true, force: true });
    }
    if (existingAgents !== null && nextAgents !== null && existingAgents !== nextAgents) {
      if (nextAgents.trim().length === 0) await rm(agentsPath, { force: true });
      else await atomicWrite(agentsPath, nextAgents);
    }
  }
  return { skillPath, agentsPath, actions };
}

export function upsertManagedBlock(source: string, block: string): string {
  const newline = source.includes("\r\n") ? "\r\n" : "\n";
  const normalizedBlock = block.replace(/\r?\n/g, newline).trimEnd();
  const start = source.indexOf(START);
  const end = source.indexOf(END);
  if (start >= 0 && end >= start) {
    const after = end + END.length;
    return `${source.slice(0, start)}${normalizedBlock}${source.slice(after)}`;
  }
  const prefix = source.length === 0 || source.endsWith(newline)
    ? source
    : `${source}${newline}`;
  const separator = prefix.length === 0 || prefix.endsWith(`${newline}${newline}`)
    ? ""
    : newline;
  return `${prefix}${separator}${normalizedBlock}${newline}`;
}

export function removeManagedBlock(source: string): string {
  const start = source.indexOf(START);
  const end = source.indexOf(END);
  if (start < 0 || end < start) return source;
  const after = end + END.length;
  return `${source.slice(0, start)}${source.slice(after)}`
    .replace(/\n{3,}/g, "\n\n")
    .replace(/\r\n(?:\r\n){2,}/g, "\r\n\r\n");
}

async function readAssets(): Promise<{ skill: string; agentsBlock: string }> {
  const packageRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
  const assetRoot = join(packageRoot, "assets", "codex");
  return {
    skill: await readFile(join(assetRoot, "SKILL.md"), "utf8"),
    agentsBlock: await readFile(join(assetRoot, "AGENTS.block.md"), "utf8"),
  };
}

function agentHome(): string {
  return process.env.BLANKMARK_AGENT_HOME ?? homedir();
}

async function readOptional(path: string): Promise<string | null> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

async function atomicWrite(target: string, content: string): Promise<void> {
  await mkdir(dirname(target), { recursive: true });
  const temporary = join(dirname(target), `.${randomUUID()}.blankmark-agent.tmp`);
  try {
    await writeFile(temporary, content, { encoding: "utf8", flag: "wx" });
    await rename(temporary, target);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}
