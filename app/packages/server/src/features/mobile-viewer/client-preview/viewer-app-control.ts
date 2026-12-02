import type { ViewerAppRequest, ViewerAppResponse } from "@getpaseo/protocol/viewer-app";
import type { PrivatePreviewHost } from "./host.js";
import { isLocalPublishTarget } from "../../store-publishing/local-publish/index.js";

export interface ViewerAppControl {
  handle(
    input: ViewerAppRequest,
    assertAuthorized: () => Promise<void>,
  ): Promise<ViewerAppResponse["payload"]>;
}
/**
 * Who may read or change the app viewers see: a connection that manages this computer or its
 * access, never a viewer's. The workspace check is separate.
 */
export function mayManageViewerApps(
  viewerDesktop: boolean | undefined,
  authorization: { allowsPermission(permission: "daemon.manage" | "access.manage"): boolean },
): boolean {
  return (
    !viewerDesktop &&
    (authorization.allowsPermission("daemon.manage") ||
      authorization.allowsPermission("access.manage"))
  );
}
export function createViewerAppControl(deps: {
  host: PrivatePreviewHost;
  targets(
    includeBuildVersions?: boolean,
    workspaceId?: string,
  ): Promise<
    Array<{
      workspaceId: string;
      scriptName: string;
      title: string;
      buildVersion?: { appId: string; releaseId?: string; createdAt?: string };
    }>
  >;
  available(target: { workspaceId: string; scriptName: string }): Promise<boolean>;
  prepare?(
    target: { workspaceId: string; scriptName: string },
    assertAuthorized: () => Promise<void>,
  ): Promise<void>;
}): ViewerAppControl {
  return {
    async handle(input, assertAuthorized) {
      await assertAuthorized();
      const targets = await Promise.all(
        (await deps.targets(input.includeBuildVersions === true, input.workspaceId))
          .filter((target) => target.workspaceId === input.workspaceId)
          .slice(0, 256)
          .map(async (target) => {
            const result: ViewerAppResponse["payload"]["targets"][number] = {
              workspaceId: target.workspaceId,
              scriptName: target.scriptName,
              title: target.title,
              available: await deps.available(target),
            };
            if (isLocalPublishTarget(target)) result.publishedBuild = true;
            if (input.includeBuildVersions && target.buildVersion)
              result.buildVersion = target.buildVersion;
            return result;
          }),
      );
      let viewers: number | undefined;
      if (input.operation === "select") {
        if (!targets.some((target) => target.scriptName === input.scriptName && target.available))
          throw new Error("PREVIEW_TARGET_DENIED");
        await assertAuthorized();
        if (
          deps.host.viewerApps.get(input.workspaceId)?.scriptName !==
          (input.expectedScriptName ?? undefined)
        )
          throw new Error("PREVIEW_TARGET_DENIED");
        await deps.prepare?.(
          { workspaceId: input.workspaceId, scriptName: input.scriptName },
          assertAuthorized,
        );
        await assertAuthorized();
        viewers = deps.host.selectViewerApp(
          { workspaceId: input.workspaceId, scriptName: input.scriptName },
          input.expectedScriptName,
        ).viewers;
      }
      await assertAuthorized();
      return {
        requestId: input.requestId,
        workspaceId: input.workspaceId,
        targets,
        selected: deps.host.viewerApps.get(input.workspaceId)?.scriptName ?? null,
        ...(viewers === undefined ? {} : { viewers }),
      };
    },
  };
}
