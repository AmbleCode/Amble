import { TeamCreateRequestSchema, type TeamCreateRequest } from "@getpaseo/protocol/team-access";
import type { PrivatePreviewHost } from "./host.js";
import type { PreviewTarget } from "./sessions.js";
import { isLocalPublishTarget } from "../../store-publishing/local-publish/index.js";

/** Shared local and remote team approval; authority is rechecked before issuance. */
export async function approvePreviewTeam(
  deps: {
    host: PrivatePreviewHost;
    targets(): Promise<PreviewTarget[]>;
    streamSources?(): Promise<readonly { id: string }[]>;
  },
  raw: TeamCreateRequest,
  assertAuthorized: () => void = () => {},
) {
  assertAuthorized();
  const input = TeamCreateRequestSchema.parse(raw);
  const targets = await deps.targets();
  assertAuthorized();
  if (
    !input.targets.every((candidate) =>
      targets.some(
        (configured) =>
          configured.workspaceId === candidate.workspaceId &&
          configured.scriptName === candidate.scriptName,
      ),
    )
  )
    throw new Error("PREVIEW_TARGET_DENIED");
  if (input.streamSourceId) {
    const sources = deps.streamSources ? await deps.streamSources() : [];
    assertAuthorized();
    if (!sources.some((source) => source.id === input.streamSourceId))
      throw new Error("PREVIEW_TARGET_DENIED");
  } else if (!input.targets.every(isLocalPublishTarget)) throw new Error("PREVIEW_TARGET_DENIED");
  if (input.allowBuildDownloads) {
    const ready = await Promise.all(
      input.targets.map((target) => deps.host.buildDownloadAvailable(target)),
    );
    assertAuthorized();
    if (!ready.every(Boolean)) throw new Error("PREVIEW_TARGET_DENIED");
  }
  assertAuthorized();
  return { team: deps.host.teams.createTeam(input) };
}
