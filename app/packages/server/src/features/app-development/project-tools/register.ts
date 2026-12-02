import { createHash, randomUUID } from "node:crypto";
import type { HostApp } from "@getpaseo/protocol/host-apps";
import { HostAppSchema } from "@getpaseo/protocol/host-apps";
import {
  isInstalledApplicationTarget,
  matchInstalledProjectTool,
} from "@getpaseo/protocol/project-tool-discovery";
import { StreamSourceIdSchema } from "@getpaseo/protocol/remote-desktop";
import type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";
import type {
  ProjectAppLaunchProfile,
  RemoteDesktopStreamApp,
} from "@getpaseo/protocol/host-settings";

export interface ProjectToolRegistrationPorts {
  allowed(): boolean;
  getProject(id: string): Promise<{ rootPath: string; archivedAt?: string | null } | null>;
  listApps(): Promise<{ supported: boolean; apps: readonly HostApp[] }>;
  /** These two operations are synchronous under the existing config owner. */
  getConfig(): MutableDaemonConfig;
  patchConfig(patch: MutableDaemonConfigPatch): unknown;
  createId?(): string;
}

export function supportsProjectToolRegistration(
  platform: NodeJS.Platform = process.platform,
): boolean {
  return platform === "win32" || platform === "darwin";
}

/** Register only; launch and viewer authority remain with their existing owners. */
export async function registerProjectToolApp(
  input: { appId: string; projectId: string; applicationOnly?: true },
  ports: ProjectToolRegistrationPorts,
): Promise<{ sourceId: string }> {
  assertAllowed(ports);
  const project = await ports.getProject(input.projectId);
  assertAllowed(ports);
  if (!project || project.archivedAt) throw new Error("STREAM_ACCESS_DENIED");
  const catalog = await ports.listApps();
  assertAllowed(ports);
  if (!catalog.supported) throw new Error("STREAM_UNAVAILABLE");
  const app = catalog.apps.find((entry) => entry.id === input.appId);
  if (!app || !HostAppSchema.safeParse(app).success) throw new Error("STREAM_UNAVAILABLE");
  const tool = registrationProfile(app, input.applicationOnly);
  const currentProject = await ports.getProject(input.projectId);
  assertAllowed(ports);
  if (!currentProject || currentProject.archivedAt || currentProject.rootPath !== project.rootPath)
    throw new Error("STREAM_REVOKED");
  // No await between reading the current list and applying its append. Concurrent
  // callers and other settings edits therefore observe the synchronous store's
  // latest state rather than replacing a pre-enumeration snapshot.
  const saved = ports.getConfig().remoteDesktop?.streamApps ?? [];
  const existing = saved.find((source) =>
    eligibleSource(source, app.target, input.projectId, tool?.projectTool, tool?.projectLaunch),
  );
  if (existing) return { sourceId: savedSourceId(existing.id) };
  if (saved.length >= 64) throw new Error("STREAM_UNAVAILABLE");
  const id = `project-app-${ports.createId?.() ?? randomUUID()}`;
  if (
    savedSourceId(id) !== id ||
    !StreamSourceIdSchema.safeParse(id).success ||
    saved.some((source) => source.id === id)
  )
    throw new Error("STREAM_UNAVAILABLE");
  ports.patchConfig({
    remoteDesktop: {
      streamApps: [
        ...saved,
        {
          id,
          kind: "file",
          targetRef: app.target,
          displayLabel: app.name,
          projectIds: [input.projectId],
          ...(tool ? { projectTool: tool.projectTool, projectLaunch: tool.projectLaunch } : {}),
        },
      ],
    },
  });
  assertAllowed(ports);
  return { sourceId: id };
}

function assertAllowed(ports: ProjectToolRegistrationPorts): void {
  if (!ports.allowed()) throw new Error("STREAM_ACCESS_DENIED");
}

function registrationProfile(app: HostApp, applicationOnly?: true) {
  if (!isInstalledApplicationTarget(app.target)) throw new Error("STREAM_UNAVAILABLE");
  if (applicationOnly) return null;
  const tool = matchInstalledProjectTool(app);
  if (!tool) throw new Error("STREAM_UNAVAILABLE");
  return tool;
}

function eligibleSource(
  source: RemoteDesktopStreamApp,
  target: string,
  projectId: string,
  projectTool: string | undefined,
  profile: ProjectAppLaunchProfile | undefined,
): boolean {
  return (
    source.kind === "file" &&
    source.targetRef === target &&
    (source.projectIds === undefined || source.projectIds.includes(projectId)) &&
    (profile
      ? source.projectTool === projectTool &&
        source.projectLaunch?.target === profile.target &&
        JSON.stringify(source.projectLaunch.arguments) === JSON.stringify(profile.arguments) &&
        JSON.stringify(source.projectLaunch.extensions ?? []) ===
          JSON.stringify(profile.extensions ?? [])
      : source.projectLaunch === undefined)
  );
}

/** Match the Desktop registry's host-owned mapping, including retained legacy ids. */
function savedSourceId(id: string): string {
  if (/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(id)) return id;
  return `app-${createHash("sha256").update(id).digest("hex").slice(0, 16)}`;
}
