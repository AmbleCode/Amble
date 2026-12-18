import { z } from "zod";
import {
  NativePreviewGrantScopeSchema,
  type NativePreviewGrantScope,
} from "@getpaseo/protocol/native-preview";
import {
  PreviewOfferSchema,
  PreviewStreamScopeSchema,
  type PreviewStreamScope,
} from "@getpaseo/protocol/client-preview";
import type { PrivatePreviewHost } from "./host.js";
import { PreviewLaunchPolicySchema } from "./access.js";
import type { PreviewTarget } from "./sessions.js";
import { isSharedItemTarget } from "./shared-item-target.js";

export const PreviewOwnerApprovalSchema = z
  .object({
    workspaceId: z.string().max(200),
    scriptName: z.string().max(200),
    label: z.string().trim().min(1).max(80),
    launchPolicy: PreviewLaunchPolicySchema.optional(),
    nativeScope: NativePreviewGrantScopeSchema.optional(),
    streamScope: PreviewStreamScopeSchema.optional(),
    allowBuildDownloads: z.literal(true).optional(),
  })
  .strict();

export interface PreviewOwnerApprovalDependencies {
  host: PrivatePreviewHost;
  targets(): Promise<Array<PreviewTarget>>;
  nativeTargets?(): Promise<Array<PreviewTarget & { projectId: string; targetId: string }>>;
  streamSources?(): Promise<readonly { id: string; displayLabel?: string }[]>;
  offer(): unknown;
  /** Records the owner's choice of one shared item; absent means items cannot be shared. */
  sharedContent?: {
    prepare(target: PreviewTarget, inUse: (target: PreviewTarget) => boolean): Promise<void>;
  };
}

/** Shared local/remote issuance; only the caller's existing authority admits it. */
export async function approvePreviewInvitation(
  deps: PreviewOwnerApprovalDependencies,
  input: z.infer<typeof PreviewOwnerApprovalSchema>,
  assertAuthorized: () => void,
  available?: (target: PreviewTarget) => Promise<boolean>,
): Promise<{ code: string; offer: unknown }> {
  assertAuthorized();
  if (isSharedItemTarget(input)) return approveSharedItem(deps, input, assertAuthorized);
  const targets = await deps.targets();
  assertAuthorized();
  let nativeScope: NativePreviewGrantScope | undefined;
  if (input.nativeScope) {
    if (input.launchPolicy && input.launchPolicy !== "attach-only")
      throw new Error("PREVIEW_ACCESS_DENIED");
    const nativeTargets = deps.nativeTargets ? await deps.nativeTargets() : null;
    assertAuthorized();
    const match = nativeTargets?.find(
      (candidate) =>
        candidate.workspaceId === input.workspaceId &&
        candidate.scriptName === input.scriptName &&
        candidate.projectId === input.nativeScope!.projectId &&
        candidate.targetId === input.nativeScope!.targetId,
    );
    if (!match) throw new Error("PREVIEW_TARGET_DENIED");
    nativeScope = input.nativeScope;
  } else if (
    !targets.some(
      (target) =>
        target.workspaceId === input.workspaceId && target.scriptName === input.scriptName,
    )
  ) {
    throw new Error("PREVIEW_TARGET_DENIED");
  }
  if (available) {
    const ready = await available(input);
    assertAuthorized();
    if (!ready) throw new Error("PREVIEW_TARGET_DENIED");
  }
  if (input.allowBuildDownloads) {
    if (nativeScope) throw new Error("PREVIEW_TARGET_DENIED");
    const downloadable = await deps.host.buildDownloadAvailable(input);
    assertAuthorized();
    if (!downloadable) throw new Error("PREVIEW_TARGET_DENIED");
  }
  // A caller-selected stream is checked against the host's current configuration.
  let streamScope: PreviewStreamScope | undefined;
  if (input.streamScope) {
    const sources = deps.streamSources ? await deps.streamSources() : [];
    assertAuthorized();
    if (!sources.some((source) => source.id === input.streamScope!.sourceId))
      throw new Error("PREVIEW_TARGET_DENIED");
    streamScope = input.streamScope;
  }
  return mintInvitation(deps, input, assertAuthorized, {
    launchPolicy: nativeScope ? "attach-only" : input.launchPolicy,
    nativeScope,
    streamScope,
  });
}

/** A shared item is watch-only: no start, stream, native or download grant can ride on it. */
async function approveSharedItem(
  deps: PreviewOwnerApprovalDependencies,
  input: z.infer<typeof PreviewOwnerApprovalSchema>,
  assertAuthorized: () => void,
): Promise<{ code: string; offer: unknown }> {
  if (input.nativeScope || input.streamScope || input.allowBuildDownloads)
    throw new Error("PREVIEW_ACCESS_DENIED");
  if (!deps.sharedContent) throw new Error("PREVIEW_TARGET_DENIED");
  // Unreachable offers fail before anything is recorded.
  deps.offer();
  await deps.sharedContent.prepare(
    { workspaceId: input.workspaceId, scriptName: input.scriptName },
    (target) => deps.host.access.grantIdsFor(target).length > 0,
  );
  assertAuthorized();
  return mintInvitation(deps, input, assertAuthorized, { launchPolicy: "attach-only" });
}

function mintInvitation(
  deps: PreviewOwnerApprovalDependencies,
  input: z.infer<typeof PreviewOwnerApprovalSchema>,
  assertAuthorized: () => void,
  scope: {
    launchPolicy?: z.infer<typeof PreviewLaunchPolicySchema> | undefined;
    nativeScope?: NativePreviewGrantScope | undefined;
    streamScope?: PreviewStreamScope | undefined;
  },
): { code: string; offer: unknown } {
  // Resolve reachability before minting. The LAN bearer retains the invitation's
  // existing expiry, consumption and cancellation lifecycle.
  const offered = deps.offer();
  assertAuthorized();
  const code = deps.host.access.approve(
    input.label,
    { workspaceId: input.workspaceId, scriptName: input.scriptName },
    scope.launchPolicy,
    scope.nativeScope,
    scope.streamScope,
    input.allowBuildDownloads,
  );
  const browserLanToken = deps.host.access.browserLanTokenFor(code);
  const direct = PreviewOfferSchema.safeParse(offered);
  return {
    code,
    offer:
      browserLanToken && direct.success && "direct" in direct.data
        ? { ...direct.data, direct: { ...direct.data.direct, browserToken: browserLanToken } }
        : offered,
  };
}
