import { BOT_IMPORT_MAX_BYTES } from "@getpaseo/protocol/bot-import";
import { saveFileToDevice } from "@/features/file-previews/device-file-save";
import { requestBotsKnowledge, supportsBotsKnowledge } from "../host-capabilities";
import type { Dot, DotsData } from "../model";

/** A bot package is a small hand-readable note, never a backup of grants or bindings. */
export const BOT_EXPORT_MAX_BYTES = 40_000;
/** The JSON share file must still fit the host's strict import limit. */
export const BOT_SHARE_EXPORT_MAX_BYTES = BOT_IMPORT_MAX_BYTES;

const SECRET_PATTERNS = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/gu,
  /\bsk-[A-Za-z0-9_-]{16,}/g,
  /\b(?:ghp|gho|ghu|ghs|github_pat)_[A-Za-z0-9_]{16,}/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/gi,
  /\b(?:password|passwd|secret|token|api[\s_-]?key|access[\s_-]?key)\s*[:=]\s*["']?[^\s"',;]{6,}/gi,
];

/** Best-effort only: instructions are the user's text, so the export says what it leaves out. */
export function redactSecrets(text: string): string {
  return SECRET_PATTERNS.reduce((value, pattern) => value.replace(pattern, "[redacted]"), text);
}

function safeBaseName(dot: Pick<Dot, "name">): string {
  const base = dot.name
    .replace(/[^\p{L}\p{N} -]/gu, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 60);
  return base || "bot";
}
export function botExportFileName(dot: Pick<Dot, "name">): string {
  return `${safeBaseName(dot)}.bot.md`;
}
export function botShareFileName(dot: Pick<Dot, "name">): string {
  return `${safeBaseName(dot)}.bot.json`;
}

/**
 * Name and instructions only. Spaces, computer grants, model and profile bindings, chats and
 * drafts stay on this device; importing a package never grants anything.
 */
export function botExportMarkdown(dot: Pick<Dot, "name" | "instructions">): string {
  const name = dot.name.trim() || "Unnamed bot";
  const instructions = redactSecrets(dot.instructions.trim());
  const body = [
    `# ${name.replace(/\s+/g, " ")}`,
    "",
    "## Instructions",
    "",
    instructions || "_No instructions._",
    "",
    "---",
    "Exported from Amble Bots. Contains the name and instructions only: no Spaces, computer",
    "access, models, chats or credentials. Review the text before sharing it.",
    "",
  ].join("\n");
  const bytes = new TextEncoder().encode(body);
  if (bytes.length <= BOT_EXPORT_MAX_BYTES) return body;
  // Cut on a character boundary and say so; a silent truncation would read as the whole bot.
  const cut = new TextDecoder()
    .decode(bytes.slice(0, BOT_EXPORT_MAX_BYTES - 200))
    .replace(/\uFFFD+$/u, "");
  return `${cut}\n\n_Truncated: instructions exceeded the export size limit._\n`;
}

export interface BotShareContents {
  skills?: Array<{ name: string; content?: string }>;
  memory?: Array<{ title: string; text: string }>;
}

function cleanSkills(contents?: BotShareContents) {
  return (contents?.skills ?? []).slice(0, 32).map((skill) => {
    const clean: { name: string; content?: string } = {
      name: redactSecrets(skill.name).slice(0, 100),
    };
    if (skill.content) clean.content = redactSecrets(skill.content).slice(0, 64 * 1024);
    return clean;
  });
}

/** Drops the least important part of an oversized package. False when nothing is left to drop. */
function dropOnePart(pkg: {
  memory?: unknown[];
  skills?: Array<{ content?: string }>;
  team?: unknown[];
}): boolean {
  if (pkg.memory?.length) return pkg.memory.pop() !== undefined;
  const skills = pkg.skills ?? [];
  for (let index = skills.length - 1; index >= 0; index--) {
    const skill = skills[index];
    if (skill?.content) {
      delete skill.content;
      return true;
    }
  }
  if (skills.length) return skills.pop() !== undefined;
  if (pkg.team?.length) return pkg.team.pop() !== undefined;
  return false;
}

/**
 * Amble bot-package/2: Bot, team projects, skills, tool settings and memories. No secrets, model
 * credentials, computer bindings or chats. The JSON is bounded to the import size and schemas.
 */
export function botSharePackage(
  dot: Dot,
  data?: Pick<DotsData, "projects" | "dots" | "chats">,
  contents?: BotShareContents,
): string {
  const bot = {
    name: (dot.name.trim() || "Unnamed bot").slice(0, 160),
    instructions: redactSecrets(dot.instructions.trim()).slice(0, 16_000),
    ...(dot.identity ? { identity: redactSecrets(dot.identity.trim()).slice(0, 2000) } : {}),
    ...(dot.mascot ? { mascot: dot.mascot.slice(0, 200) } : {}),
  };
  const team = (data?.projects ?? [])
    .filter((project) => project.dotIds.includes(dot.id))
    .slice(0, 32)
    .map((project) => ({
      project: redactSecrets(project.name).slice(0, 160),
      bots: project.dotIds
        .filter((id) => id !== dot.id)
        .map((id) => data?.dots.find((row) => row.id === id)?.name.trim() ?? "")
        .filter(Boolean)
        .map((name) => redactSecrets(name).slice(0, 160))
        .slice(0, 64),
    }));
  const skills = cleanSkills(contents);
  const memory = (contents?.memory ?? []).slice(0, 128).map((row) => ({
    title: redactSecrets(row.title).slice(0, 160),
    text: redactSecrets(row.text).slice(0, 4000),
  }));
  const toolSettings = dot.policy ? { policy: { ...dot.policy } } : undefined;
  const pkg = {
    schema: "amble.bot-package/2" as const,
    bot,
    ...(team.length ? { team } : {}),
    ...(skills.length ? { skills } : {}),
    ...(toolSettings ? { toolSettings } : {}),
    ...(memory.length ? { memory } : {}),
  };
  const fit = () => new TextEncoder().encode(JSON.stringify(pkg, null, 2)).length;
  while (fit() > BOT_SHARE_EXPORT_MAX_BYTES) {
    if (!dropOnePart(pkg)) break;
  }
  return JSON.stringify(pkg, null, 2);
}

async function hostShareContents(
  dot: Dot,
  data?: Pick<DotsData, "chats">,
): Promise<BotShareContents> {
  const chat = data?.chats
    .filter((row) => row.dotId === dot.id && row.serverId && row.agentId)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  if (!chat?.serverId || !chat.agentId || !supportsBotsKnowledge(chat.serverId))
    return { skills: [], memory: [] };
  const serverId = chat.serverId;
  const agentId = chat.agentId;
  const snapshot = await requestBotsKnowledge(serverId, {
    action: "snapshot",
    agentId,
  }).catch(() => null);
  const memory =
    snapshot?.type === "snapshot"
      ? snapshot.snapshot.memories
          .filter((row) => !row.deleted && row.origin.dotId === dot.id)
          .map((row) => ({ title: row.title, text: row.text }))
      : [];
  const listed = await requestBotsKnowledge(serverId, {
    action: "list_skills",
    agentId,
  }).catch(() => null);
  const skills: Array<{ name: string; content?: string }> = [];
  if (listed?.type === "skills") {
    for (const skill of listed.skills.slice(0, 32)) {
      const detail = await requestBotsKnowledge(serverId, {
        action: "read_skill",
        agentId,
        skillId: skill.id,
        ...(skill.projectId ? { projectId: skill.projectId } : {}),
      }).catch(() => null);
      skills.push({
        name: skill.name || skill.id,
        ...(detail?.type === "skill" ? { content: detail.skill.content } : {}),
      });
    }
  }
  return { skills, memory };
}

export async function exportBotPackage(
  dot: Dot,
  data?: Pick<DotsData, "projects" | "dots" | "chats">,
): Promise<void> {
  const contents = await hostShareContents(dot, data);
  await saveFileToDevice(
    new TextEncoder().encode(botSharePackage(dot, data, contents)),
    botShareFileName(dot),
    {
      isActive: () => true,
      maximumBytes: BOT_SHARE_EXPORT_MAX_BYTES,
      fallbackName: "bot.bot.json",
      mimeType: "application/json",
    },
  );
}
