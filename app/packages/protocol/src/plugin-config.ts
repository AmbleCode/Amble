// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { z } from "zod";

export const PluginIdSchema = z.string().regex(/^[a-z][a-z0-9-]*$/);
// Semver validation belongs at the manifest/runtime boundary, not on the wire.
export const PluginRequirementsSchema = z.object({
  paseo: z.string().optional(),
  app: z.string().optional(),
  // Amble spelling of `paseo` (the foundation runtime range). Wins when both are present.
  amble: z.string().optional(),
  lyre: z.string().optional(),
  capabilities: z.array(z.string().min(1).max(80)).max(32).optional(),
});
export type PluginRequirements = z.infer<typeof PluginRequirementsSchema>;

export const DirectoryPluginSourceSchema = z.object({
  source: z.literal("directory"),
  path: z.string().min(1),
  enabled: z.boolean().optional(),
  /**
   * The owner trusts this registry plugin enough to apply its reviewed update pin automatically.
   * Absent means updates wait for an explicit review.
   */
  trusted: z.boolean().optional(),
  // COMPAT(pluginRequired): added in v0.20.4, older configs and daemons omit this field; remove compat note after 2027-06-09.
  required: z.boolean().optional(),
});

export const PluginSourceSchema = z.discriminatedUnion("source", [DirectoryPluginSourceSchema]);

export type PluginSource = z.infer<typeof PluginSourceSchema>;
