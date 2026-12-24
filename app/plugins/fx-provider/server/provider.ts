// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { runAcpProvider } from "@amble/plugin/server/acp";
import type { ProviderRegistration } from "@amble/plugin/server/provider";
import { fileToolTransformer } from "./file-tools.js";

export function createFxProvider(): ProviderRegistration {
  return {
    requiresConfiguration: true,
    ...runAcpProvider({
      id: "fx",
      label: "fx",
      description: "Vercel Labs' native coding agent through `fx acp`",
      icon: "icon.svg",
      command: ["fx", "acp"],
      transformers: [fileToolTransformer],
    }),
    docsUrl: "https://www.amblecode.com/docs/providers.html",
  };
}
