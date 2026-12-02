import { defineRpc } from "@amble/plugin";
import { z } from "zod";

export const MINIMUM_CLAUDE_VERSION = "2.1.287";
export const PluginIdentifier = z
  .string()
  .trim()
  .max(200)
  .regex(
    /^[a-zA-Z0-9][a-zA-Z0-9._-]*@[a-zA-Z0-9][a-zA-Z0-9._-]*$/,
    "Enter a Claude plugin as name@marketplace.",
  );
// Accept remote catalogs only. Host paths, shell syntax and credentials are not inputs.
export const MarketplaceSource = z
  .string()
  .trim()
  .max(1024)
  .refine((value) => {
    if (/^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_.-]+(?:#[a-zA-Z0-9._/-]+)?$/.test(value)) return true;
    try {
      const url = new URL(value);
      return (
        url.protocol === "https:" &&
        !url.username &&
        !url.password &&
        !/[\s\\"'`$<>|;&]/.test(value)
      );
    } catch {
      return false;
    }
  }, "Enter a GitHub owner/repository or an HTTPS marketplace URL without credentials.");

export const PluginItem = z.object({
  id: PluginIdentifier,
  version: z.string().max(100),
  scope: z.enum(["user", "project", "local", "managed", "session", "synced"]),
  enabled: z.boolean(),
});
export function isUserInstallation(plugin: z.infer<typeof PluginItem>): boolean {
  // Native skills directories and inline/synced/builtin plugins have no user install
  // record to update or remove, even when a listing labels their settings as user scope.
  return (
    plugin.scope === "user" &&
    !["skills-dir", "inline", "synced", "builtin"].includes(plugin.id.split("@")[1]!)
  );
}
export const listPlugins = defineRpc({
  name: "list",
  input: z.object({}).strict(),
  output: z.object({
    version: z.string(),
    compatible: z.boolean(),
    plugins: z.array(PluginItem).max(1000),
  }),
});
export const managePlugin = defineRpc({
  name: "manage",
  input: z
    .object({
      action: z.enum(["install", "enable", "disable", "uninstall", "update"]),
      id: PluginIdentifier,
    })
    .strict(),
  output: z.object({ changed: z.literal(true) }),
});
export const addMarketplace = defineRpc({
  name: "add-marketplace",
  input: z.object({ source: MarketplaceSource }).strict(),
  output: z.object({ added: z.literal(true) }),
});
