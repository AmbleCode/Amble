// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { runAcpProvider } from "@amble/plugin/server/acp";
import type { ProviderRegistration } from "@amble/plugin/server/provider";
import { createHopliteInstallation } from "./installation.js";
import { runPhaseTransformer } from "./run-phase.js";

export function createHopliteProvider(): ProviderRegistration {
  return {
    requiresConfiguration: true,
    ...runAcpProvider({
      id: "hoplite",
      label: "Hoplite",
      description: "Hoplite's coding agent through the local `hoplite acp` bridge",
      icon: "icon.svg",
      command: ["hoplite", "acp"],
      acpOptions: { workspaceOnlyCatalog: true },
      transformers: [runPhaseTransformer],
    }),
    docsUrl: "https://www.amblecode.com/docs/providers.html",
    installation: createHopliteInstallation(),
  };
}
