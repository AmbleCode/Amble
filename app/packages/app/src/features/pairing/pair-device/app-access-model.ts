import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { WorkspaceDescriptor } from "@/stores/session-store";

export type AppAccessState = Awaited<ReturnType<DaemonClient["getPreviewAccessState"]>>;
export type AppAccessTarget = AppAccessState["targets"][number];
export type AppAccessDevice = AppAccessState["devices"][number];

/** What the host's records say about an app right now. `null` means they say nothing worth a badge. */
export type AppStatus = "running" | "notResponding" | "unavailable" | null;

export interface AppAccessApp {
  key: string;
  target: AppAccessTarget;
  /** Workspace, project and script, so two apps with one title keep distinct accessible names. */
  context: string;
  status: AppStatus;
  devices: AppAccessDevice[];
}

export interface AppAccessWorkspace {
  key: string;
  /** Empty when this session does not know the workspace, so no heading is drawn. */
  name: string;
  apps: AppAccessApp[];
}

export interface AppAccessProject {
  key: string;
  /** Empty for apps whose workspace this session does not know. */
  name: string;
  projectId: string;
  rootPath: string;
  colorKey: string;
  workspaces: AppAccessWorkspace[];
  appCount: number;
  deviceCount: number;
}

export interface AppAccessOtherDevice {
  device: AppAccessDevice;
  context: string;
}

export interface AppAccessGroups {
  projects: AppAccessProject[];
  /** Grants whose app is not in the shareable list. They stay visible so they can be revoked. */
  otherDevices: AppAccessOtherDevice[];
}

type Workspaces = ReadonlyMap<string, WorkspaceDescriptor> | undefined;

const appKey = (item: { workspaceId: string; scriptName: string }) =>
  `${item.workspaceId}\u0000${item.scriptName}`;

function workspaceName(workspace: WorkspaceDescriptor): string {
  return workspace.title?.trim() || workspace.name;
}

function projectName(workspace: WorkspaceDescriptor): string {
  return workspace.projectCustomName?.trim() || workspace.projectDisplayName || "";
}

export function shareTargetContext(
  target: Pick<AppAccessTarget, "workspaceId" | "scriptName" | "title">,
  workspace: WorkspaceDescriptor | undefined,
): string {
  if (!workspace)
    return target.scriptName === target.title ? target.workspaceId : target.scriptName;
  const name = workspaceName(workspace);
  const project = projectName(workspace);
  const parts = [name];
  if (project && project !== name) parts.push(project);
  if (target.scriptName && target.scriptName !== target.title) parts.push(target.scriptName);
  return parts.filter(Boolean).join(" · ");
}

function appStatus(target: AppAccessTarget, workspace: WorkspaceDescriptor | undefined): AppStatus {
  if (!target.available) return "unavailable";
  // A published build is a saved file, not a process, so it has no running state.
  if (target.publishedBuild) return null;
  const script = workspace?.scripts?.find((entry) => entry.scriptName === target.scriptName);
  if (script?.lifecycle !== "running") return null;
  return script.health === "unhealthy" ? "notResponding" : "running";
}

const byName = <T extends { name: string }>(left: T, right: T) => {
  // Unnamed groups (unknown workspaces) go last.
  if (!left.name || !right.name) return Number(!left.name) - Number(!right.name);
  return left.name.localeCompare(right.name);
};

/** Group the host's shareable apps by project then workspace, with each app's grants beside it. */
export function groupAppAccess(state: AppAccessState, workspaces: Workspaces): AppAccessGroups {
  const devicesByApp = new Map<string, AppAccessDevice[]>();
  for (const device of state.devices) {
    const key = appKey(device);
    devicesByApp.set(key, [...(devicesByApp.get(key) ?? []), device]);
  }

  const projects = new Map<string, AppAccessProject>();
  const listed = new Set<string>();
  for (const target of state.targets) {
    const key = appKey(target);
    listed.add(key);
    const workspace = workspaces?.get(target.workspaceId);
    const projectKey = workspace?.projectId ?? "";
    let project = projects.get(projectKey);
    if (!project) {
      project = {
        key: projectKey,
        name: workspace ? projectName(workspace) : "",
        projectId: projectKey,
        rootPath: workspace?.projectRootPath ?? "",
        colorKey: workspace?.project?.projectKey ?? projectKey,
        workspaces: [],
        appCount: 0,
        deviceCount: 0,
      };
      projects.set(projectKey, project);
    }
    const workspaceKey = workspace ? target.workspaceId : "";
    let group = project.workspaces.find((entry) => entry.key === workspaceKey);
    if (!group) {
      group = { key: workspaceKey, name: workspace ? workspaceName(workspace) : "", apps: [] };
      project.workspaces.push(group);
    }
    const devices = devicesByApp.get(key) ?? [];
    group.apps.push({
      key,
      target,
      context: shareTargetContext(target, workspace),
      status: appStatus(target, workspace),
      devices,
    });
    project.appCount += 1;
    project.deviceCount += devices.length;
  }

  for (const project of projects.values()) {
    project.workspaces.sort(byName);
    for (const group of project.workspaces)
      group.apps.sort((left, right) => left.target.title.localeCompare(right.target.title));
  }

  const otherDevices = state.devices
    .filter((device) => !listed.has(appKey(device)))
    .map((device) => {
      const workspace = workspaces?.get(device.workspaceId);
      return {
        device,
        context: shareTargetContext({ ...device, title: "" }, workspace),
      };
    });

  return { projects: [...projects.values()].sort(byName), otherDevices };
}
