// Behaviour adapted from the agent-importers plugin in
// NousResearch/hermes-official-plugins (MIT). See legal/licenses/hermes-official-plugins-2fadff8-MIT.txt.
// Original: agent-importers/importer.py. Changed for Amble: the host scans read-only and
// returns a reviewable plan; the existing Memory and reviewed setup-import owners perform writes.
import { z } from "zod";

export const AGENT_SETUP_SOURCES = ["claude-code", "codex", "cursor"] as const;
export const AgentSetupSourceSchema = z.enum(AGENT_SETUP_SOURCES);
export type AgentSetupSource = z.infer<typeof AgentSetupSourceSchema>;

export const AGENT_SETUP_LIMITS = {
  memoryEntriesPerSource: 200,
  memoryEntriesTotal: 400,
  skillsPerSource: 20,
  skillsTotal: 40,
  filesPerSkill: 32,
  maxFileBytes: 128 * 1024,
  maxSkillBytes: 512 * 1024,
  maxSourceFileBytes: 1024 * 1024,
  maxEntryChars: 4000,
  maxEntriesPerFile: 120,
  /** One scan response stays small enough to review on a phone. */
  maxScanBytes: 8 * 1024 * 1024,
} as const;

const id = z.string().regex(/^[a-f0-9]{64}$/u);
const relativePath = z
  .string()
  .min(1)
  .max(200)
  .refine(
    (value) =>
      !value.startsWith("/") &&
      !value.includes("\\") &&
      !/^[A-Za-z]:/u.test(value) &&
      value.split("/").every((part) => !!part && part !== "." && part !== ".."),
    "Expected a path relative to the source folder",
  );
const namespace = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/u);

const AgentSetupOriginSchema = z.strictObject({
  /** Path relative to the source's own folder, never an absolute home path. */
  path: relativePath,
  heading: z.string().min(1).max(120).nullable(),
});
export const AgentSetupMemoryEntrySchema = z.strictObject({
  id,
  title: z.string().min(1).max(120),
  /** Final entry text including its provenance line, as the person will review it. */
  text: z.string().min(1).max(AGENT_SETUP_LIMITS.maxEntryChars),
  source: AgentSetupSourceSchema,
  origin: AgentSetupOriginSchema,
});
export type AgentSetupMemoryEntry = z.infer<typeof AgentSetupMemoryEntrySchema>;

export const AgentSetupSkillFileSchema = z.strictObject({
  /** Relative to the skill folder: `SKILL.md`, `references/guide.md`. */
  path: relativePath,
  content: z.string().max(AGENT_SETUP_LIMITS.maxFileBytes),
});
export type AgentSetupSkillFile = z.infer<typeof AgentSetupSkillFileSchema>;

export const AgentSetupSkillSchema = z.strictObject({
  id,
  /** The reviewed destination name. SKILL.md frontmatter was normalised to match it. */
  name: namespace,
  description: z.string().min(1).max(1024),
  source: AgentSetupSourceSchema,
  origin: AgentSetupOriginSchema,
  files: z.array(AgentSetupSkillFileSchema).min(1).max(AGENT_SETUP_LIMITS.filesPerSkill),
  /** Files present in the skill folder that Amble cannot install as text. */
  omitted: z.array(relativePath).max(64),
  /** Non-null means this skill cannot be imported; the reason is shown and it is not selectable. */
  blockedReason: z.string().min(1).max(240).nullable(),
});
export type AgentSetupSkill = z.infer<typeof AgentSetupSkillSchema>;

const AgentSetupSkipSchema = z.strictObject({
  kind: z.enum(["memory", "skill", "file"]),
  path: relativePath,
  reason: z.string().min(1).max(200),
});
export const AgentSetupSourceReportSchema = z.strictObject({
  source: AgentSetupSourceSchema,
  found: z.boolean(),
  /** Display location, for example `~/.claude`. */
  location: z.string().min(1).max(80),
  memory: z.array(AgentSetupMemoryEntrySchema).max(AGENT_SETUP_LIMITS.memoryEntriesPerSource),
  skills: z.array(AgentSetupSkillSchema).max(AGENT_SETUP_LIMITS.skillsPerSource),
  skipped: z.array(AgentSetupSkipSchema).max(200),
});
export type AgentSetupSourceReport = z.infer<typeof AgentSetupSourceReportSchema>;

export const AgentSetupScanRequestSchema = z.strictObject({
  type: z.literal("agent.setup.scan.request"),
  requestId: z.string().max(200),
  sources: z.array(AgentSetupSourceSchema).min(1).max(3),
});
export const AgentSetupScanResponseSchema = z.strictObject({
  type: z.literal("agent.setup.scan.response"),
  payload: z.strictObject({
    requestId: z.string(),
    sources: z.array(AgentSetupSourceReportSchema).max(3),
    notices: z.array(z.string().min(1).max(200)).max(8),
  }),
});
export const AgentSetupScanResultSchema = z.strictObject({
  sources: z.array(AgentSetupSourceReportSchema).max(3),
  notices: z.array(z.string().min(1).max(200)).max(8),
});
export type AgentSetupScanResult = z.infer<typeof AgentSetupScanResultSchema>;
