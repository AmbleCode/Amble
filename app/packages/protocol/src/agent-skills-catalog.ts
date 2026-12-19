// Agent skill catalog RPC (Amble-owned).
// Amble-owned protocol additions.
// messages.ts imports these and adds them to its unions.
import { z } from "zod";

export const AgentSkillCatalogItemSchema = z.object({
  id: z.string().max(150),
  name: z.string().max(100),
  description: z.string().max(240),
  source: z.enum(["lyre", "user", "project"]),
  scope: z.enum(["computer", "project"]),
  // COMPAT(projectSkillCatalog): absent on host-wide entries and older hosts.
  projectId: z.string().max(150).optional(),
  projectName: z.string().max(240).optional(),
  providers: z.array(z.string().max(40)).max(4),
  installed: z.boolean(),
  editable: z.boolean(),
  removable: z.boolean(),
  revision: z.string().regex(/^[a-f0-9]{64}$/u),
  // COMPAT(skillLibrary): only sent for `includeLibrary` requests.
  library: z
    .object({
      group: z.enum(["built-in", "optional"]),
      category: z.string().max(100),
      hasScripts: z.boolean(),
      needsHermes: z.boolean().optional(),
    })
    .optional(),
});
export type AgentSkillCatalogItem = z.infer<typeof AgentSkillCatalogItemSchema>;
export const AgentSkillCatalogDetailSchema = AgentSkillCatalogItemSchema.extend({
  content: z.string().max(128 * 1024),
  files: z.array(z.string().max(240)).max(32),
});
export type AgentSkillCatalogDetail = z.infer<typeof AgentSkillCatalogDetailSchema>;
export const AgentSkillsCatalogListRequestSchema = z.object({
  type: z.literal("agent.skills.catalog.list.request"),
  requestId: z.string(),
  // Older clients omit this and continue to receive only computer-wide entries.
  includeProjectSkills: z.boolean().optional(),
  // Lists the shipped skill library instead of installed skills. Gated by `skillLibrary`.
  includeLibrary: z.boolean().optional(),
});
export const AgentSkillsCatalogInstallRequestSchema = z.object({
  type: z.literal("agent.skills.catalog.install.request"),
  requestId: z.string(),
  id: z.string().max(150),
});
export const AgentSkillsCatalogInstallAllRequestSchema = z.object({
  type: z.literal("agent.skills.catalog.install_all.request"),
  requestId: z.string(),
});
export const AgentSkillsCatalogReadRequestSchema = z.object({
  type: z.literal("agent.skills.catalog.read.request"),
  requestId: z.string(),
  id: z.string().max(150),
  projectId: z.string().max(150).optional(),
});
export const AgentSkillsCatalogSaveRequestSchema = z.object({
  type: z.literal("agent.skills.catalog.save.request"),
  requestId: z.string(),
  id: z.string().max(150),
  projectId: z.string().max(150).optional(),
  content: z.string().max(128 * 1024),
  expectedRevision: z.string().regex(/^[a-f0-9]{64}$/u),
});
export const AgentSkillsCatalogRemoveRequestSchema = z.object({
  type: z.literal("agent.skills.catalog.remove.request"),
  requestId: z.string(),
  id: z.string().max(150),
  projectId: z.string().max(150).optional(),
  expectedRevision: z.string().regex(/^[a-f0-9]{64}$/u),
});

export const AgentSkillsCatalogListResponseSchema = z.object({
  type: z.literal("agent.skills.catalog.list.response"),
  payload: z.object({
    requestId: z.string(),
    items: z.array(AgentSkillCatalogItemSchema).max(1000),
  }),
});
export const AgentSkillsCatalogReadResponseSchema = z.object({
  type: z.literal("agent.skills.catalog.read.response"),
  payload: z.object({ requestId: z.string(), detail: AgentSkillCatalogDetailSchema.nullable() }),
});
export const AgentSkillsCatalogSaveResponseSchema = z.object({
  type: z.literal("agent.skills.catalog.save.response"),
  payload: z.object({
    requestId: z.string(),
    status: z.enum(["saved", "conflict"]),
    detail: AgentSkillCatalogDetailSchema.nullable(),
  }),
});
export const AgentSkillsCatalogInstallResponseSchema = z.object({
  type: z.literal("agent.skills.catalog.install.response"),
  payload: z.object({
    requestId: z.string(),
    status: z.enum(["installed", "conflict"]),
    detail: AgentSkillCatalogDetailSchema.nullable(),
  }),
});
export const AgentSkillsCatalogInstallAllResponseSchema = z.object({
  type: z.literal("agent.skills.catalog.install_all.response"),
  payload: z.object({
    requestId: z.string(),
    installed: z.number().int().min(0).max(1000),
    added: z.number().int().min(0).max(1000),
    conflicts: z.array(z.string().max(100)).max(1000),
  }),
});
export const AgentSkillsCatalogRemoveResponseSchema = z.object({
  type: z.literal("agent.skills.catalog.remove.response"),
  payload: z.object({
    requestId: z.string(),
    status: z.enum(["removed", "conflict"]),
    detail: AgentSkillCatalogDetailSchema.nullable(),
  }),
});
