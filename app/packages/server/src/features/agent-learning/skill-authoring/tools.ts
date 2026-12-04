import { z } from "zod";
import type { PaseoToolDefinition } from "../../../server/agent/tools/types.js";
import { SkillAuthoringError, type SkillScope } from "./contracts.js";
import type { SkillAuthoringService } from "./service.js";

export interface SkillAuthoringToolPort {
  service: Pick<SkillAuthoringService, "submitSkillProposal" | "listProposals">;
  /** The host's own binding of the caller to its project; never a model-supplied value. */
  resolveCaller(callerAgentId: string): Promise<{ agentId: string; projectId: string } | null>;
}
type Register = (
  name: string,
  config: Omit<PaseoToolDefinition, "name" | "handler" | "group" | "scope" | "permission">,
  handler: PaseoToolDefinition["handler"],
) => void;

const name = z.string().trim().min(1).max(100);
const scope = z.enum(["project", "user"]).default("project");
const rationale = z.string().trim().min(1).max(2000);
const evidence = z
  .array(z.strictObject({ kind: z.string().min(1).max(40), ref: z.string().min(1).max(300) }))
  .max(12)
  .default([]);
const requestId = z.string().min(1).max(120).optional();

const REVIEW_NOTE =
  " This only queues a proposal for the owner. It never writes a skill; do not claim it is saved or installed, and wait for owner review.";

/**
 * Proposal-only tools. There is deliberately no approve, reject or write tool: an agent can never
 * decide its own proposal.
 */
export function registerSkillAuthoringToolsInScope(
  scopeInfo: { callerAgentId?: string; agentSchemas?: boolean; voiceOnly?: boolean },
  port: SkillAuthoringToolPort | undefined,
  register: Register,
) {
  if ((!scopeInfo.callerAgentId && !scopeInfo.agentSchemas) || scopeInfo.voiceOnly || !port) return;
  const agentId = scopeInfo.callerAgentId;

  const definitions = [
    {
      name: "propose_skill_patch",
      description:
        "Propose a targeted edit to an existing skill (preferred over creating). Give exact oldText/newText pairs; each oldText must match exactly once. baseRevision is the revision you read." +
        REVIEW_NOTE,
      schema: z.strictObject({
        skillName: name,
        scope,
        baseRevision: z.string().min(1).max(100).optional(),
        patch: z
          .array(z.strictObject({ oldText: z.string().min(1), newText: z.string() }))
          .min(1)
          .max(12),
        rationale,
        evidence,
        requestId,
      }),
      build: (a: Record<string, unknown>) => ({ action: "patch" as const, ...a }),
    },
    {
      name: "propose_skill_create",
      description:
        "Propose a new reusable skill as a complete agentskills.io SKILL.md (frontmatter name matching skillName, description, then instructions) with optional references/ or assets/ text files." +
        REVIEW_NOTE,
      schema: z.strictObject({
        skillName: name,
        scope,
        content: z
          .string()
          .min(1)
          .max(128 * 1024),
        references: z
          .array(z.strictObject({ path: z.string().min(1).max(180), content: z.string().min(1) }))
          .max(8)
          .optional(),
        rationale,
        evidence,
        requestId,
      }),
      build: (a: Record<string, unknown>) => ({ action: "create" as const, ...a }),
    },
    {
      name: "propose_skill_delete",
      description:
        "Propose archiving a skill that is wrong, duplicated or obsolete. The owner reviews the full content before anything is removed." +
        REVIEW_NOTE,
      schema: z.strictObject({
        skillName: name,
        scope,
        baseRevision: z.string().min(1).max(100).optional(),
        rationale,
        evidence,
        requestId,
      }),
      build: (a: Record<string, unknown>) => ({ action: "archive" as const, ...a }),
    },
  ] as const;

  const fail = (code: string) => ({
    content: [{ type: "text" as const, text: code }],
    structuredContent: { code },
    isError: true,
  });

  for (const definition of definitions)
    register(
      definition.name,
      { description: definition.description, inputSchema: definition.schema },
      async (raw) => {
        try {
          if (!agentId) throw new SkillAuthoringError("SKILL_AUTHORING_DENIED");
          const caller = await port.resolveCaller(agentId);
          if (!caller || caller.agentId !== agentId)
            throw new SkillAuthoringError("SKILL_AUTHORING_DENIED");
          const parsed = definition.schema.safeParse(raw);
          if (!parsed.success) throw new SkillAuthoringError("SKILL_AUTHORING_INVALID");
          const result = await port.service.submitSkillProposal({
            ...(definition.build(parsed.data) as {
              action: "create" | "patch" | "archive";
              skillName: string;
              scope: SkillScope;
              rationale: string;
              evidence: { kind: string; ref: string }[];
            }),
            origin: "agent",
            proposedBy: caller,
          });
          return {
            content: [{ type: "text", text: JSON.stringify(result) }],
            structuredContent: result,
          };
        } catch (error) {
          return fail(
            error instanceof SkillAuthoringError ? error.code : "SKILL_AUTHORING_UNAVAILABLE",
          );
        }
      },
    );

  register(
    "list_skill_proposals",
    {
      description:
        "List your own skill proposals and whether the owner has approved, rejected or left them pending.",
      inputSchema: z.strictObject({}),
    },
    async () => {
      try {
        if (!agentId) throw new SkillAuthoringError("SKILL_AUTHORING_DENIED");
        const caller = await port.resolveCaller(agentId);
        if (!caller || caller.agentId !== agentId)
          throw new SkillAuthoringError("SKILL_AUTHORING_DENIED");
        const proposals = await port.service.listProposals({ agentId });
        const structuredContent = { proposals };
        return {
          content: [{ type: "text", text: JSON.stringify(structuredContent) }],
          structuredContent,
        };
      } catch (error) {
        return fail(
          error instanceof SkillAuthoringError ? error.code : "SKILL_AUTHORING_UNAVAILABLE",
        );
      }
    },
  );
}
