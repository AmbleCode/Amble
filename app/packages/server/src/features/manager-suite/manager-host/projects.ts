import { lstatSync, realpathSync } from "node:fs";
import path from "node:path";
import type { ManagerIdentity, ManagerProposal, ManagerTask } from "@getpaseo/protocol/manager";
import {
  ManagerError,
  managerDigest,
  type ManagerAuthority,
  type ManagerProjectPorts,
  type ManagerStore,
} from "../manager/index.js";
import type { ManagerAuthorityPorts } from "./authority.js";
import { createProjectDirectory } from "../../../server/project-directory-service.js";
import {
  createPersistedProjectRecord,
  type ProjectRegistry,
  type WorkspaceRegistry,
} from "../../../server/workspace-registry.js";
import type { WorkspaceProvisioningService } from "../../../server/session/workspace-provisioning/index.js";

/** Prospective IDs are metadata until approval; the existing directory and provisioning owners create them. */
export function createManagerProjects(ports: {
  hostId: string;
  parentPath: string;
  store(): ManagerStore;
  authority: ManagerAuthorityPorts;
  projects: ProjectRegistry;
  workspaces: WorkspaceRegistry;
  provisioning: WorkspaceProvisioningService;
}) {
  const owner = (authority: ManagerAuthority) => {
    authority.assertScope({ kind: "host" });
    const principal = authority.durablePrincipal?.principalId;
    if (
      principal &&
      !ports.authority.principal(principal)?.permissions.includes("workspace.manage")
    )
      throw new ManagerError("MANAGER_ACCESS_DENIED");
  };
  const parent = () => {
    const resolved = realpathSync(ports.parentPath);
    const stat = lstatSync(ports.parentPath);
    if (!stat.isDirectory() || stat.isSymbolicLink())
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    return { resolved, key: `${stat.dev}:${stat.ino}` };
  };
  const planKey = (managerId: string, principalKey: string, requestId: string) =>
    managerDigest([ports.hostId, managerId, principalKey, requestId, "new-project"]);
  const location = (reservationId: string) =>
    path.join(parent().resolved, `Manager-${reservationId.slice(0, 20)}`);
  const guard = (authority: ManagerAuthority) => {
    owner(authority);
    const captured = parent();
    return {
      assertCurrent() {
        owner(authority);
        const actual = parent();
        if (actual.resolved !== captured.resolved || actual.key !== captured.key)
          throw new ManagerError("MANAGER_PLACEMENT_CHANGED");
      },
    };
  };
  const valid = (proposal: ManagerProposal, reservationId: string) => {
    if (
      !proposal.newProject ||
      proposal.output.hostId !== ports.hostId ||
      proposal.output.projectId !== `project-manager-${reservationId}` ||
      proposal.output.workspaceId !== `wks_manager_${reservationId}` ||
      !proposal.projects.some(
        (p) =>
          p.hostId === ports.hostId &&
          p.projectId === proposal.output.projectId &&
          p.workspaceId === proposal.output.workspaceId &&
          p.name === proposal.newProject!.name,
      )
    )
      throw new ManagerError("MANAGER_SCOPE_INVALID");
  };
  const inspect: ManagerProjectPorts["inspectApprovedProject"] = async (input, authority) => {
    const current = guard(authority);
    valid(input.approved, input.reservation.reservationId);
    const project = await ports.projects.get(input.approved.output.projectId);
    const workspace = await ports.workspaces.get(input.approved.output.workspaceId);
    current.assertCurrent();
    if (!project || !workspace) return null;
    if (
      project.archivedAt ||
      workspace.archivedAt ||
      workspace.projectId !== project.projectId ||
      path.resolve(project.rootPath) !== location(input.reservation.reservationId) ||
      path.resolve(workspace.cwd) !== path.resolve(project.rootPath)
    )
      throw new ManagerError("MANAGER_PLACEMENT_CHANGED");
    const stat = lstatSync(workspace.cwd);
    if (!stat.isDirectory() || stat.isSymbolicLink())
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    return current;
  };
  const projects: ManagerProjectPorts = {
    async planNewProject(manager, draft, authority) {
      const current = guard(authority);
      if (
        manager.scope.kind !== "host" ||
        !draft.newProject ||
        draft.output.hostId !== ports.hostId
      )
        throw new ManagerError("MANAGER_SCOPE_INVALID");
      const reservationId = planKey(manager.id, authority.principalKey, authority.requestId);
      const original = draft.output;
      const target = {
        hostId: ports.hostId,
        projectId: `project-manager-${reservationId}`,
        workspaceId: `wks_manager_${reservationId}`,
      };
      const replace = <T extends { hostId: string; projectId: string; workspaceId: string }>(
        value: T,
      ): T =>
        value.hostId === original.hostId &&
        value.projectId === original.projectId &&
        value.workspaceId === original.workspaceId
          ? { ...value, ...target }
          : value;
      if (
        draft.sources.some(
          (s) =>
            s.hostId === original.hostId &&
            s.projectId === original.projectId &&
            s.workspaceId === original.workspaceId,
        )
      )
        throw new ManagerError("MANAGER_SOURCE_UNAVAILABLE");
      current.assertCurrent();
      return {
        reservationId,
        assertCurrent: current.assertCurrent,
        proposal: {
          ...draft,
          projects: draft.projects.map((p) => ({
            ...replace(p),
            ...(p.projectId === original.projectId ? { name: draft.newProject!.name } : {}),
          })),
          steps: draft.steps.map(replace),
          reviewer: replace(draft.reviewer),
          output: replace(draft.output),
        },
      };
    },
    async validatePlannedProject(input, authority) {
      const current = guard(authority);
      valid(input.proposal, input.reservation.reservationId);
      if (input.reservation.principalKey !== authority.principalKey)
        throw new ManagerError("MANAGER_ACCESS_DENIED");
      const project = await ports.projects.get(input.proposal.output.projectId);
      const workspace = await ports.workspaces.get(input.proposal.output.workspaceId);
      current.assertCurrent();
      if (project || workspace) throw new ManagerError("MANAGER_PLACEMENT_CHANGED");
      return current;
    },
    async createApprovedProject(input, authority) {
      const current = guard(authority);
      valid(input.approved, input.reservation.reservationId);
      if (
        !input.task.approved ||
        input.task.approved.proposalDigest !== input.approved.digest ||
        input.reservation.principalKey !== authority.principalKey
      )
        throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
      const timestamp = new Date().toISOString();
      await createProjectDirectory(
        {
          parentPath: parent().resolved,
          name: path.basename(location(input.reservation.reservationId)),
        },
        {
          assertCurrent: current.assertCurrent,
          registerProject: async (rootPath) => {
            current.assertCurrent();
            if (rootPath !== location(input.reservation.reservationId))
              throw new ManagerError("MANAGER_SCOPE_INVALID");
            const record = createPersistedProjectRecord({
              projectId: input.approved.output.projectId,
              rootPath,
              kind: "non_git",
              displayName: input.approved.newProject!.name,
              createdAt: timestamp,
              updatedAt: timestamp,
            });
            await ports.projects.upsert(record);
            current.assertCurrent();
            return record;
          },
        },
      );
      current.assertCurrent();
      await ports.provisioning.createWorkspaceForDirectory(
        location(input.reservation.reservationId),
        input.approved.newProject!.name,
        input.approved.output.projectId,
        {
          workspaceId: input.approved.output.workspaceId,
          expectsInitialAgent: true,
          assertCurrent: current.assertCurrent,
        },
      );
      current.assertCurrent();
      const found = await inspect(input, authority);
      if (!found) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      return found;
    },
    inspectApprovedProject: inspect,
  };
  return {
    projects,
    async authorizeProspective(
      manager: ManagerIdentity,
      proposal: ManagerProposal,
      authority: ManagerAuthority,
      task?: ManagerTask,
    ) {
      const record = task && ports.store().getTask(task.id, authority.principalKey);
      const reservation = record?.projectReservationId
        ? ports.store().projects.get(record.projectReservationId)
        : ports.store().projects.find(manager.id, authority.principalKey, authority.requestId);
      if (!reservation) throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
      const checked = await projects.validatePlannedProject(
        { task, proposal, reservation },
        authority,
        "propose",
      );
      checked.assertCurrent();
    },
  };
}
