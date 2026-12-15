// Behaviour adapted from the agent-importers plugin in
// NousResearch/hermes-official-plugins (MIT). See legal/licenses/hermes-official-plugins-2fadff8-MIT.txt.
// Original: agent-importers/importer.py. Changed for Amble: only text-only skills are read,
// always read-only, bounded, and returned for review. No memory, guidance or rules file,
// credential file, MCP configuration, permission rule or executable is read or imported.
import { createHash } from "node:crypto";
import { readdir, readFile, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join, relative as relativePath, sep } from "node:path";
import {
  AGENT_SETUP_LIMITS,
  type AgentSetupSkill,
  type AgentSetupSkillFile,
  type AgentSetupSource,
  type AgentSetupSourceReport,
  type AgentSetupScanResult,
} from "@getpaseo/protocol/agent-setup-import";
import {
  parseSkillFrontmatter,
  skillReferencePaths,
} from "../../agent-learning/skill-authoring/conformance.js";
import {
  MAX_FILE,
  SECRET,
  admitted,
} from "../../../server/orchestration-skills/setup-import-validation.js";

const SOURCE_DIR: Record<AgentSetupSource, string> = {
  "claude-code": ".claude",
  codex: ".codex",
  cursor: ".cursor",
};
const TEXT_FILE =
  /(?:\.(?:md|txt|json|yaml|yml|csv|toml)|(?:^|\/)(?:LICENSE|NOTICE)(?:\.[a-z]+)?)$/i;
const EXECUTABLE_PATH = /(?:^|\/)(?:hooks?|scripts?|settings)(?:[./]|$)/i;
const NS = /^[a-z][a-z0-9-]{0,63}$/u;
const MAX_SKILL_WALK = 500;

export interface AgentSetupScanOptions {
  /** The account home whose known agent folders are read. Never wire input. */
  home?: string;
  sources: readonly AgentSetupSource[];
  signal?: AbortSignal;
}

interface EntryTotals {
  skills: number;
  bytes: number;
}

const hash = (parts: readonly string[]) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex");

function slugName(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 64)
    .replace(/-+$/u, "");
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

/** A source folder must resolve inside the account home; a link elsewhere is not scanned. */
async function insideHome(home: string, path: string): Promise<boolean> {
  try {
    const [realHome, realPath] = await Promise.all([realpath(home), realpath(path)]);
    const relative = relativePath(realHome, realPath);
    return (
      relative === "" ||
      (relative !== ".." &&
        !relative.startsWith(`..${sep}`) &&
        !relative.startsWith(sep) &&
        !/^[A-Za-z]:/u.test(relative))
    );
  } catch {
    return false;
  }
}

async function readText(path: string, maxBytes: number): Promise<string | null> {
  const info = await stat(path);
  if (!info.isFile() || info.size > maxBytes) return null;
  const bytes = await readFile(path);
  return new TextDecoder("utf-8").decode(bytes).replace(/^\uFEFF/u, "");
}

interface WalkedFile {
  relative: string;
  absolute: string;
  symlink: boolean;
}

async function walkFiles(root: string, depth = 4, limit = MAX_SKILL_WALK): Promise<WalkedFile[]> {
  const found: WalkedFile[] = [];
  const visit = async (directory: string, prefix: string, remaining: number): Promise<void> => {
    if (remaining <= 0) return;
    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (found.length >= limit) return;
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      const absolute = join(directory, entry.name);
      if (entry.isSymbolicLink()) {
        found.push({ relative, absolute, symlink: true });
        continue;
      }
      if (entry.isDirectory()) {
        if (depth > 0) await visit(absolute, relative, remaining - 1);
        continue;
      }
      if (entry.isFile()) found.push({ relative, absolute, symlink: false });
    }
    return;
  };
  await visit(root, "", depth);
  return found;
}

function frontmatter(content: string): { name: string; description: string; body: string } | null {
  const parsed = parseSkillFrontmatter(content);
  if (!parsed) return null;
  return {
    name: parsed.fields.name ?? "",
    description: parsed.fields.description ?? "",
    body: parsed.body,
  };
}

interface SkillCandidate {
  folder: string;
  files: WalkedFile[];
}

async function skillCandidates(root: string, recursive: boolean): Promise<SkillCandidate[]> {
  const candidates: SkillCandidate[] = [];
  if (!(await isDirectory(root))) return candidates;
  if (recursive) {
    const walked = await walkFiles(root);
    const folders = [
      ...new Set(
        walked
          .filter((file) => file.relative.endsWith("/SKILL.md"))
          .map((file) => file.relative.slice(0, -"/SKILL.md".length)),
      ),
    ].filter(Boolean);
    const owned: string[] = [];
    for (const folder of folders.sort((a, b) => a.localeCompare(b))) {
      if (owned.some((parent) => folder.startsWith(`${parent}/`))) continue;
      owned.push(folder);
      candidates.push({
        folder,
        files: walked.filter((row) => row.relative.startsWith(`${folder}/`)),
      });
    }
  } else {
    let directories;
    try {
      directories = await readdir(root, { withFileTypes: true });
    } catch {
      return candidates;
    }
    for (const entry of directories.sort((a, b) => a.name.localeCompare(b.name))) {
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
      const folder = entry.name;
      try {
        const content = await readText(join(root, folder, "SKILL.md"), MAX_FILE);
        if (content === null) continue;
      } catch {
        continue;
      }
      candidates.push({
        folder,
        files: (await walkFiles(join(root, folder))).map((file) => {
          file.relative = `${folder}/${file.relative}`;
          return file;
        }),
      });
    }
  }
  return candidates;
}

function blockedReasonFor(error: unknown): string {
  const code = error instanceof Error ? error.message : "";
  if (code === "SETUP_IMPORT_CREDENTIALS_DENIED")
    return "A file contains something that looks like a credential.";
  if (code === "SETUP_IMPORT_EXECUTABLE_UNSUPPORTED")
    return "Contains executable or hook content, which Amble does not install as a skill package.";
  if (code === "SETUP_IMPORT_SKILL_NONCONFORMANT")
    return "The skill references files or fields Amble cannot install as a text package.";
  if (code === "SETUP_IMPORT_TOO_LARGE") return "Larger than the 512 KiB reviewed skill limit.";
  return "The reviewed skill importer would refuse this package.";
}

async function readSkillDefinition(
  candidate: SkillCandidate,
): Promise<
  | { definition: WalkedFile; content: string; meta: ReturnType<typeof frontmatter> }
  | { skip: string }
> {
  const definition = candidate.files.find(
    (file) => file.relative === `${candidate.folder}/SKILL.md`,
  );
  if (!definition || definition.symlink)
    return { skip: "SKILL.md is a link or could not be read." };
  let content: string | null = null;
  try {
    content = await readText(definition.absolute, MAX_FILE);
  } catch {
    return { skip: "SKILL.md could not be read." };
  }
  if (content === null) return { skip: "SKILL.md is larger than 128 KiB." };
  if (candidate.folder.length + "/SKILL.md".length > 180)
    return { skip: "The path is too long to review." };
  return { definition, content, meta: frontmatter(content) };
}

function skillMetaProblem(meta: ReturnType<typeof frontmatter>): string | null {
  if (!meta) return "SKILL.md needs a YAML frontmatter block.";
  if (!meta.name || !NS.test(meta.name))
    return "The skill name must be 1-64 lowercase letters, digits and single hyphens.";
  if (!meta.description) return "The skill needs a description.";
  return null;
}

async function collectSkillFiles(
  source: AgentSetupSource,
  candidate: SkillCandidate,
  definition: WalkedFile,
  content: string,
  meta: { name: string; description: string; body: string },
): Promise<{
  files: AgentSetupSkillFile[];
  omitted: string[];
  blocked: string | null;
  bytes: number;
}> {
  const files: AgentSetupSkillFile[] = [{ path: "SKILL.md", content }];
  const omitted: string[] = [];
  let bytes = Buffer.byteLength(content, "utf8");
  let blocked: string | null = null;
  for (const file of candidate.files) {
    if (file.relative === definition.relative) continue;
    const relative = file.relative.slice(candidate.folder.length + 1);
    if (file.symlink || relative.length > 180) {
      omitted.push(relative.slice(0, 180));
      continue;
    }
    if (!TEXT_FILE.test(relative) || EXECUTABLE_PATH.test(relative)) {
      omitted.push(relative);
      continue;
    }
    let text: string | null = null;
    try {
      text = await readText(file.absolute, MAX_FILE);
    } catch {
      omitted.push(relative);
      continue;
    }
    if (text === null || !text.trim()) {
      omitted.push(relative);
      continue;
    }
    bytes += Buffer.byteLength(text, "utf8");
    if (
      files.length >= AGENT_SETUP_LIMITS.filesPerSkill ||
      bytes > AGENT_SETUP_LIMITS.maxSkillBytes
    ) {
      blocked = "Larger than the 512 KiB reviewed skill limit.";
      break;
    }
    if (SECRET.test(text)) {
      blocked = "A companion file contains something that looks like a credential.";
      break;
    }
    files.push({ path: relative, content: text });
  }
  const referencedOmitted = [...new Set(skillReferencePaths(meta.body))].filter((reference) =>
    omitted.includes(reference),
  );
  if (!blocked && referencedOmitted.length)
    blocked = `It references files Amble cannot install: ${referencedOmitted.slice(0, 3).join(", ")}.`;
  if (!blocked) blocked = admissionProblem(source, candidate, meta.name, files);
  return { files, omitted, blocked, bytes };
}

function admissionProblem(
  source: AgentSetupSource,
  candidate: SkillCandidate,
  namespace: string,
  files: AgentSetupSkillFile[],
): string | null {
  try {
    admitted({
      projectId: "agent-setup-scan",
      kind: "skill",
      namespace,
      target: "agents",
      targets: ["agents", "claude"],
      source: `${source}: ${candidate.folder}`,
      files,
    });
    return null;
  } catch (error) {
    return blockedReasonFor(error);
  }
}

async function scanSkills(options: {
  source: AgentSetupSource;
  root: string;
  recursive: boolean;
  totals: EntryTotals;
  signal?: AbortSignal;
}): Promise<{ skills: AgentSetupSkill[]; skipped: AgentSetupSourceReport["skipped"] }> {
  const { source, root, recursive, totals, signal } = options;
  const skills: AgentSetupSkill[] = [];
  const skipped: AgentSetupSourceReport["skipped"] = [];
  const skip = (kind: "skill" | "file", path: string, reason: string) => {
    if (skipped.length < 200) skipped.push({ kind, path, reason });
  };
  for (const candidate of await skillCandidates(root, recursive)) {
    if (signal?.aborted) throw new Error("AGENT_SETUP_CANCELED");
    const limit =
      totals.bytes >= AGENT_SETUP_LIMITS.maxScanBytes
        ? "The scan size limit was reached."
        : totals.skills >= AGENT_SETUP_LIMITS.skillsTotal
          ? "The scan skill limit was reached."
          : skills.length >= AGENT_SETUP_LIMITS.skillsPerSource
            ? "The per-source skill limit was reached."
            : null;
    if (limit) {
      skip("skill", candidate.folder, limit);
      continue;
    }
    const read = await readSkillDefinition(candidate);
    if ("skip" in read) {
      skip("skill", candidate.folder, read.skip);
      continue;
    }
    const problem = skillMetaProblem(read.meta);
    if (!read.meta || problem) {
      const skill = blockedSkill(
        source,
        candidate,
        read.content,
        problem ?? "The skill cannot be reviewed.",
      );
      skills.push(skill);
      totals.bytes += Buffer.byteLength(read.content, "utf8");
      totals.skills++;
      continue;
    }
    const collected = await collectSkillFiles(
      source,
      candidate,
      read.definition,
      read.content,
      read.meta,
    );
    skills.push({
      id: hash([
        source,
        "skill",
        candidate.folder,
        ...collected.files.map((file) => `${file.path}:${file.content}`),
      ]),
      name: read.meta.name,
      description: read.meta.description.slice(0, 1024),
      source,
      origin: { path: `${candidate.folder}/SKILL.md`, heading: null },
      files: collected.files,
      omitted: collected.omitted.slice(0, 64),
      blockedReason: collected.blocked,
    });
    totals.bytes += collected.bytes;
    totals.skills++;
  }
  return { skills, skipped };
}

function blockedSkill(
  source: AgentSetupSource,
  candidate: SkillCandidate,
  content: string,
  reason: string,
): AgentSetupSkill {
  return {
    id: hash([source, "skill", candidate.folder, content]),
    name: slugName(candidate.folder) || `skill-${hash([source, candidate.folder]).slice(0, 8)}`,
    description: "This skill cannot be imported as reviewed.",
    source,
    origin: { path: `${candidate.folder}/SKILL.md`, heading: null },
    files: [{ path: "SKILL.md", content }],
    omitted: [],
    blockedReason: reason,
  };
}

/** Read-only scan of known per-account agent folders. Never accepts a path from the wire. */
export async function scanAgentSetups(
  options: AgentSetupScanOptions,
): Promise<AgentSetupScanResult> {
  const home = options.home ?? homedir();
  const totals: EntryTotals = { skills: 0, bytes: 0 };
  const sources: AgentSetupSourceReport[] = [];
  for (const source of new Set(options.sources)) {
    if (options.signal?.aborted) throw new Error("AGENT_SETUP_CANCELED");
    const directory = SOURCE_DIR[source];
    const root = join(home, directory);
    const found = (await isDirectory(root)) && (await insideHome(home, root));
    const report: AgentSetupSourceReport = {
      source,
      found,
      location: `~/${directory}`,
      skills: [],
      skipped: [],
    };
    if (found) {
      const skills = await scanSkills({
        source,
        root: join(root, "skills"),
        recursive: source === "cursor",
        totals,
        signal: options.signal,
      });
      report.skills = skills.skills;
      report.skipped.push(...skills.skipped);
      report.skipped = report.skipped.slice(0, 200);
    }
    sources.push(report);
  }
  const notices: string[] = [
    "Only text-only skills are read. Memory, API keys, credential files, MCP configuration and permission rules are never read or imported.",
  ];
  if (totals.skills >= AGENT_SETUP_LIMITS.skillsTotal)
    notices.push("The skill limit was reached; later skills were left out.");
  return { sources, notices };
}
