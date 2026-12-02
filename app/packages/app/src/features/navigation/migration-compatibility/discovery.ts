import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";

export type MigrationCompatibilityClient = Pick<DaemonClient, "listDirectory">;
export type ConfigurationKind =
  | "instructions"
  | "rules"
  | "skills"
  | "commands"
  | "agents"
  | "configuration";
export type ConfigurationOrigin = "shared" | "claude" | "codex" | "opencode";
export interface DiscoveredConfiguration {
  path: string;
  kind: ConfigurationKind;
  origin: ConfigurationOrigin;
}
export interface DiscoveryIssue {
  path: string;
  code: "COMPATIBILITY_DIRECTORY_UNAVAILABLE";
}
export interface CompatibilityReport {
  files: DiscoveredConfiguration[];
  checkedDirectories: string[];
  issues: DiscoveryIssue[];
  limited: boolean;
}

export const COMPATIBILITY_SCAN_LIMITS = {
  directories: 32,
  entriesPerDirectory: 400,
  files: 100,
  nestedDepth: 3,
} as const;

interface DirectoryTask {
  path: string;
  origin: ConfigurationOrigin;
  kind?: ConfigurationKind;
  depth: number;
}
type DirectoryEntry = Awaited<
  ReturnType<MigrationCompatibilityClient["listDirectory"]>
>["entries"][number];

const rootFiles: Record<string, [ConfigurationKind, ConfigurationOrigin]> = {
  "AGENTS.md": ["instructions", "shared"],
  "AGENTS.override.md": ["instructions", "codex"],
  "CLAUDE.md": ["instructions", "claude"],
  "CLAUDE.local.md": ["instructions", "claude"],
  ".mcp.json": ["configuration", "claude"],
  "opencode.json": ["configuration", "opencode"],
  "opencode.jsonc": ["configuration", "opencode"],
};
const rootDirectories: Record<string, ConfigurationOrigin> = {
  ".claude": "claude",
  ".codex": "codex",
  ".agents": "shared",
  ".opencode": "opencode",
};
const claudeDirectories: Record<string, ConfigurationKind> = {
  rules: "rules",
  skills: "skills",
  commands: "commands",
  agents: "agents",
};

function safeName(name: string): boolean {
  return (
    name.length > 0 &&
    name.length <= 240 &&
    name !== "." &&
    name !== ".." &&
    !/[/\\:]/u.test(name) &&
    !/\p{Cc}/u.test(name)
  );
}

function childTask(task: DirectoryTask, entry: DirectoryEntry): DirectoryTask | null {
  if (entry.kind !== "directory") return null;
  const path = task.path === "." ? entry.name : `${task.path}/${entry.name}`;
  if (task.path === ".") {
    const origin = rootDirectories[entry.name];
    return origin ? { path, origin, depth: 0 } : null;
  }
  if (task.path === ".claude") {
    const kind = claudeDirectories[entry.name];
    return kind ? { path, origin: task.origin, kind, depth: 0 } : null;
  }
  if ((task.path === ".agents" || task.path === ".opencode") && entry.name === "skills") {
    return { path, origin: task.origin, kind: "skills", depth: 0 };
  }
  if (!task.kind || task.depth >= COMPATIBILITY_SCAN_LIMITS.nestedDepth) return null;
  return { ...task, path, depth: task.depth + 1 };
}

function fileMetadata(task: DirectoryTask, entry: DirectoryEntry): DiscoveredConfiguration | null {
  if (entry.kind !== "file") return null;
  const path = task.path === "." ? entry.name : `${task.path}/${entry.name}`;
  if (task.path === ".") {
    const value = rootFiles[entry.name];
    return value ? { path, kind: value[0], origin: value[1] } : null;
  }
  if (task.path === ".claude") {
    if (entry.name === "CLAUDE.md") return { path, kind: "instructions", origin: "claude" };
    if (entry.name === "settings.json" || entry.name === "settings.local.json") {
      return { path, kind: "configuration", origin: "claude" };
    }
  }
  if (task.path === ".codex" && entry.name === "config.toml") {
    return { path, kind: "configuration", origin: "codex" };
  }
  if (!task.kind) return null;
  if (task.kind === "skills" && entry.name !== "SKILL.md") return null;
  if (task.kind !== "skills" && !entry.name.endsWith(".md")) return null;
  return { path, kind: task.kind, origin: task.origin };
}

/** Metadata only; the existing host filesystem gateway owns authorization and symlink policy. */
export async function discoverProjectConfiguration(
  client: MigrationCompatibilityClient,
  cwd: string,
  isCurrent: () => boolean = () => true,
): Promise<CompatibilityReport | null> {
  const report: CompatibilityReport = {
    files: [],
    checkedDirectories: [],
    issues: [],
    limited: false,
  };
  const queue: DirectoryTask[] = [{ path: ".", origin: "shared", depth: 0 }];
  const visited = new Set<string>();
  while (queue.length > 0 && visited.size < COMPATIBILITY_SCAN_LIMITS.directories) {
    if (!isCurrent()) return null;
    const task = queue.shift()!;
    if (visited.has(task.path)) continue;
    visited.add(task.path);
    let entries: DirectoryEntry[];
    try {
      const directory = await client.listDirectory(cwd, task.path);
      if (!isCurrent()) return null;
      entries = directory.entries;
      report.checkedDirectories.push(task.path);
    } catch {
      if (!isCurrent()) return null;
      report.issues.push({ path: task.path, code: "COMPATIBILITY_DIRECTORY_UNAVAILABLE" });
      continue;
    }
    if (entries.length > COMPATIBILITY_SCAN_LIMITS.entriesPerDirectory) report.limited = true;
    for (const entry of entries.slice(0, COMPATIBILITY_SCAN_LIMITS.entriesPerDirectory)) {
      if (!safeName(entry.name)) continue;
      const file = fileMetadata(task, entry);
      if (file) {
        if (report.files.length < COMPATIBILITY_SCAN_LIMITS.files) report.files.push(file);
        else report.limited = true;
      }
      const child = childTask(task, entry);
      if (child) queue.push(child);
      else if (task.kind && entry.kind === "directory") report.limited = true;
    }
  }
  if (queue.length > 0) report.limited = true;
  report.files.sort((left, right) => left.path.localeCompare(right.path));
  return report;
}
