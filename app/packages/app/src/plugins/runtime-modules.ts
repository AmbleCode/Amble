import * as terminalAppearanceRuntime from "@/features/workspaces/terminal-appearance/extension/index";
import { registerPluginRuntimeModule } from "./evaluate";

/**
 * Registers the runtime modules that heavier features contribute to add-on client code.
 * Add-ons can be evaluated before any panel renders (a fresh install has no restored workspace),
 * so this must not depend on panel registration. Idempotent.
 */
export function ensurePluginRuntimeModules(): void {
  registerPluginRuntimeModule(
    ["@getpaseo/plugin/client/terminal-appearance", "@lyre/plugin/client/terminal-appearance"],
    terminalAppearanceRuntime,
  );
}
