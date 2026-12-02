import {
  isLocalPublishTarget,
  type LocalPublishManager,
} from "../../store-publishing/local-publish/index.js";
import type { PreviewHostDependencies } from "./host.js";

type PreviewSources = Pick<
  PreviewHostDependencies,
  | "isConfiguredService"
  | "resolve"
  | "launch"
  | "onInteraction"
  | "idleDeadline"
  | "idleState"
  | "onLeaseRevoked"
>;

/** Reserved publication names never enter development scripts or per-client lifecycles. */
export function createLocalPublishPreviewAdapters(
  published: Pick<
    LocalPublishManager,
    "isConfiguredTarget" | "resolvePreviewRuntime" | "ensureServing"
  >,
  development: PreviewSources,
): PreviewSources {
  return {
    isConfiguredService: (target) =>
      isLocalPublishTarget(target)
        ? published.isConfiguredTarget(target)
        : development.isConfiguredService(target),
    resolve: (principal, target) =>
      isLocalPublishTarget(target)
        ? published.resolvePreviewRuntime(target)
        : development.resolve(principal, target),
    launch: (principal, target) =>
      isLocalPublishTarget(target)
        ? published.ensureServing(target)
        : development.launch(principal, target),
    onInteraction: (principal, target) =>
      isLocalPublishTarget(target)
        ? null
        : (development.onInteraction?.(principal, target) ?? null),
    idleDeadline: (principal, target) =>
      isLocalPublishTarget(target) ? null : (development.idleDeadline?.(principal, target) ?? null),
    idleState: (principal, target) =>
      isLocalPublishTarget(target)
        ? { appRunning: published.resolvePreviewRuntime(target) !== null }
        : (development.idleState?.(principal, target) ?? { appRunning: false }),
    onLeaseRevoked: (principal, target, remaining) => {
      if (!isLocalPublishTarget(target)) development.onLeaseRevoked?.(principal, target, remaining);
    },
  };
}
