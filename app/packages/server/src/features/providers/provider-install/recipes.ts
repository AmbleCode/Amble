export const PROVIDER_INSTALL_RECIPES = [
  {
    id: "codex",
    label: "Codex",
    package: "@openai/codex",
    version: "0.154.0",
    binary: "codex",
    runtime: "node",
    dependencies: {
      "@openai/codex": "0.154.0",
    },
  },
  {
    id: "claude",
    label: "Claude Code",
    package: "@anthropic-ai/claude-code",
    version: "2.1.287",
    binary: "claude",
    runtime: "node",
    dependencies: {
      "@anthropic-ai/claude-code": "2.1.287",
    },
  },
  {
    id: "opencode",
    label: "OpenCode",
    package: "@opencode/cli",
    version: "2.1.2",
    nativeMaterialization: "opencode-v2-locked",
    // Recognition only: existing v1 managed copies retain their fixed update recipe.
    legacyPackages: ["opencode-ai"],
    binary: "opencode",
    runtime: "node",
    dependencies: {
      "@opencode/cli": "2.1.2",
    },
  },
  {
    id: "copilot",
    label: "GitHub Copilot",
    package: "@github/copilot",
    version: "1.0.83",
    binary: "copilot",
    runtime: "node",
    dependencies: {
      "@github/copilot": "1.0.83",
    },
  },
  {
    id: "pi",
    label: "Pi",
    package: "@earendil-works/pi-coding-agent",
    version: "1.7.0",
    // Recognition only: existing managed copies remain eligible for an explicit update.
    legacyPackages: ["@mariozechner/pi-coding-agent"],
    binary: "pi",
    runtime: "node",
    dependencies: {
      "@earendil-works/pi-coding-agent": "1.7.0",
    },
  },
  {
    id: "omp",
    label: "Oh My Pi",
    package: "@oh-my-pi/pi-coding-agent",
    version: "18.1.19",
    // Private managed-install revision; dependency refreshes need not change the CLI version.
    installationRevision: 2,
    binary: "omp",
    runtime: "bun",
    dependencies: {
      "@oh-my-pi/pi-coding-agent": "18.1.19",
      bun: "1.3.14",
    },
    // The optional ONNX install helper otherwise pulls unpatched sprintf-js via roarr.
    overrides: {
      "onnxruntime-node@1.21.0": { "global-agent": "4.1.3" },
      zod: "4.6.6",
    },
  },
] as const;

// Private update target; never offered for a fresh installation.
export const LEGACY_OPENCODE_INSTALL_RECIPE = {
  id: "opencode",
  label: "OpenCode",
  package: "opencode-ai",
  version: "1.18.30",
  assetName: "opencode-v1",
  binary: "opencode",
  runtime: "node",
  dependencies: {
    "opencode-ai": "1.18.30",
  },
} as const;

export type ProviderInstallRecipe =
  | (typeof PROVIDER_INSTALL_RECIPES)[number]
  | typeof LEGACY_OPENCODE_INSTALL_RECIPE;
