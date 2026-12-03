import type { ProviderRuntimeSettings } from "../../../server/agent/provider-launch-config.js";
import {
  botFolderPlaces,
  noOtherBotFolders,
} from "../../agent-session/bots/folder-move/other-places/index.js";
import {
  claudeConfigDir,
  createClaudeContinuationResolver,
} from "../../../server/agent/providers/claude/index.js";
import type { ClaudeContinuationResolver } from "../../../server/agent/providers/claude/index.js";
import {
  codexHome,
  createCodexContinuationResolver,
} from "../../../server/agent/providers/codex/index.js";
import type { CodexContinuationResolver } from "../../../server/agent/providers/codex/index.js";
import {
  copilotHome,
  createCopilotContinuationResolver,
} from "../../../server/agent/providers/copilot/index.js";
import type { CopilotContinuationResolver } from "../../../server/agent/providers/copilot/index.js";
import {
  createOpenCodeContinuationResolver,
  createOpenCodeSnapshotLinker,
  type OpenCodeContinuationResolver,
  type OpenCodeKnownHome,
  type OpenCodeSnapshotLinker,
} from "../../../server/agent/providers/opencode/index.js";
import {
  createOmpContinuationResolver,
  ompAgentDir,
} from "../../../server/agent/providers/omp/index.js";
import type { OmpContinuationResolver } from "../../../server/agent/providers/omp/index.js";
import {
  createPiContinuationResolver,
  piAgentDir,
} from "../../../server/agent/providers/pi/index.js";
import type { PiContinuationResolver } from "../../../server/agent/providers/pi/index.js";

/**
 * The resolved provider view the account-home lists are rebuilt from. The registry's provider
 * entry satisfies this structurally; only these fields are read.
 */
export interface ContinuationProviderView {
  definition: { id: string };
  derivedFromProviderId: string | null;
  runtimeSettings?: ProviderRuntimeSettings;
}

/** Managed account roots and prebuilt resolvers the registry may inject. */
export interface NativeContinuationOptions {
  /** This host's own Amble folder, the only one whose moved Bot folders are believed. */
  ambleHome?: string;
  openCodeAccountRoot?: string;
  ompAccountRoot?: string;
  copilotAccountRoot?: string;
  codexAccountRoot?: string;
  claudeAccountRoot?: string;
  resolveOpenCodeContinuation?: OpenCodeContinuationResolver;
  linkOpenCodeSnapshot?: OpenCodeSnapshotLinker;
  resolveCopilotContinuation?: CopilotContinuationResolver;
  resolvePiContinuation?: PiContinuationResolver;
  resolveOmpContinuation?: OmpContinuationResolver;
  resolveClaudeContinuation?: ClaudeContinuationResolver;
  resolveCodexContinuation?: CodexContinuationResolver;
}

export interface ContinuationComposition {
  options: {
    resolveCodexContinuation: CodexContinuationResolver;
    resolveClaudeContinuation: ClaudeContinuationResolver;
    resolvePiContinuation: PiContinuationResolver;
    resolveOmpContinuation: OmpContinuationResolver;
    resolveCopilotContinuation: CopilotContinuationResolver;
    resolveOpenCodeContinuation: OpenCodeContinuationResolver;
    linkOpenCodeSnapshot: OpenCodeSnapshotLinker | undefined;
  };
  update(resolvedProviders: ReadonlyMap<string, ContinuationProviderView>): void;
}

/**
 * Multi-account support: build the continuation resolvers and the per-provider native home lists
 * they read. Resolvers are created before the registry resolves providers and read the lists after,
 * so a derived provider's configured account home is found when its session resumes.
 */
export function nativeContinuationOptions(
  options: NativeContinuationOptions,
): ContinuationComposition {
  let openCodeHomes: OpenCodeKnownHome[] = [];
  const resolveOpenCodeContinuation =
    options.resolveOpenCodeContinuation ??
    createOpenCodeContinuationResolver(() => openCodeHomes, {
      managedAccountRoot: options.openCodeAccountRoot,
    });
  const linkOpenCodeSnapshot =
    options.linkOpenCodeSnapshot ??
    (options.openCodeAccountRoot
      ? createOpenCodeSnapshotLinker(() => openCodeHomes, options.openCodeAccountRoot)
      : undefined);
  let codexHomes: string[] = [];
  let claudeHomes: string[] = [];
  let copilotHomes: string[] = [];
  const resolveCopilotContinuation =
    options.resolveCopilotContinuation ??
    createCopilotContinuationResolver(() => copilotHomes, options.copilotAccountRoot);
  let piHomes: string[] = [];
  let ompHomes: string[] = [];
  const resolvePiContinuation =
    options.resolvePiContinuation ?? createPiContinuationResolver(() => piHomes);
  const resolveOmpContinuation =
    options.resolveOmpContinuation ??
    createOmpContinuationResolver(() => ompHomes, options.ompAccountRoot);
  const otherFolders = options.ambleHome ? botFolderPlaces(options.ambleHome) : noOtherBotFolders;
  const resolveClaudeContinuation = createClaudeContinuationResolver(
    () => claudeHomes,
    options.claudeAccountRoot,
    otherFolders,
  );
  const resolveCodexContinuation = createCodexContinuationResolver(
    () => codexHomes,
    options.codexAccountRoot,
    otherFolders,
  );
  return {
    options: {
      resolveCodexContinuation,
      resolveClaudeContinuation,
      resolvePiContinuation,
      resolveOmpContinuation,
      resolveCopilotContinuation,
      resolveOpenCodeContinuation,
      linkOpenCodeSnapshot,
    },
    update: (resolvedProviders) => {
      claudeHomes = [...resolvedProviders.values()]
        .filter(
          (provider) =>
            provider.definition.id === "claude" || provider.derivedFromProviderId === "claude",
        )
        .map((provider) => claudeConfigDir({ ...process.env, ...provider.runtimeSettings?.env }));

      codexHomes = [...resolvedProviders.values()]
        .filter(
          (provider) =>
            provider.definition.id === "codex" || provider.derivedFromProviderId === "codex",
        )
        .map((provider) => codexHome({ ...process.env, ...provider.runtimeSettings?.env }));

      const nativeHomes = (base: string, home: (env: NodeJS.ProcessEnv) => string) =>
        [...resolvedProviders.values()]
          .filter(
            (provider) =>
              provider.definition.id === base || provider.derivedFromProviderId === base,
          )
          .map((provider) => home({ ...process.env, ...provider.runtimeSettings?.env }));
      openCodeHomes = [...resolvedProviders.values()]
        .filter(
          (provider) =>
            provider.definition.id === "opencode" || provider.derivedFromProviderId === "opencode",
        )
        .map((provider) => ({ env: { ...process.env, ...provider.runtimeSettings?.env } }));
      copilotHomes = nativeHomes("copilot", copilotHome);
      piHomes = nativeHomes("pi", piAgentDir);
      ompHomes = nativeHomes("omp", ompAgentDir);
    },
  };
}
