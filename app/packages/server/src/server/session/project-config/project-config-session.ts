// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Modified by Amble: planning runs only after the existing known-project read boundary.
import { inspectPreviewLaunch } from "../../../features/app-development/app-preview/inspect.js";
import {
  discoverProjectScripts,
} from "../../../features/knowledge-and-memory/project-scripts/index.js";
import { resolve } from "path";
import type pino from "pino";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../messages.js";
import type { ProjectRegistry } from "../../workspace-registry.js";
import type {
  ProjectConfigRpcError,
  ProjectConfigStore,
} from "../../../utils/paseo-config-file.js";
import { hasUncommittedWorktreeSetupChanges } from "./worktree-setup-commit-status.js";

export interface ProjectConfigSessionHost {
  emit(msg: SessionOutboundMessage): void;
}

export interface ProjectConfigSessionOptions {
  host: ProjectConfigSessionHost;
  projectRegistry: Pick<ProjectRegistry, "list">;
  projectConfigStore: Pick<ProjectConfigStore, "resolveRoot" | "readForEdit" | "write">;
  logger: pino.Logger;
}

/**
 * A client's read/write surface for a project's on-disk paseo.json. Resolves the
 * request's repoRoot against the known (non-archived) project roots — accepting a
 * trailing slash or a symlink via realpath — then reads or writes the config
 * substrate and emits the matching response. Reaches no state beyond the injected
 * project registry, project config store, and the outbound channel.
 */
export class ProjectConfigSession {
  private readonly host: ProjectConfigSessionHost;
  private readonly projectRegistry: Pick<ProjectRegistry, "list">;
  private readonly projectConfigStore: Pick<
    ProjectConfigStore,
    "resolveRoot" | "readForEdit" | "write"
  >;
  private readonly logger: pino.Logger;

  constructor(options: ProjectConfigSessionOptions) {
    this.host = options.host;
    this.projectRegistry = options.projectRegistry;
    this.projectConfigStore = options.projectConfigStore;
    this.logger = options.logger;
  }

  async handleReadProjectConfigRequest(
    msg: Extract<SessionInboundMessage, { type: "read_project_config_request" }>,
  ): Promise<void> {
    const repoRoot = await this.resolveKnownProjectRoot(msg.repoRoot);
    if (!repoRoot) {
      this.emitProjectConfigReadFailure(msg, { code: "project_not_found" });
      return;
    }

    const result = await this.projectConfigStore.readForEdit(repoRoot);
    if (!result.ok) {
      this.logger.warn(
        { repoRoot, requestId: msg.requestId, outcome: result.error.code },
        "Failed to read project config",
      );
      this.emitProjectConfigReadFailure(msg, result.error, repoRoot);
      return;
    }

    if (result.config === null) {
      this.logger.debug(
        { repoRoot, requestId: msg.requestId, outcome: "missing_project_config" },
        "Project config missing",
      );
    }

    const setupCommitStatus = await this.readSetupCommitStatus(repoRoot, result.config);
    const scriptDiscovery = this.readScriptDiscovery(repoRoot, result.config);
    const previewPlan =
      msg.previewPort === undefined
        ? undefined
        : await this.readPreviewPlan(repoRoot, msg.previewPort);

    this.host.emit({
      type: "read_project_config_response",
      payload: {
        requestId: msg.requestId,
        repoRoot,
        ok: true,
        config: result.config,
        ...(scriptDiscovery === undefined ? {} : { scriptDiscovery }),
        ...(previewPlan === undefined ? {} : { previewPlan }),
        revision: result.revision,
        ...(setupCommitStatus === null
          ? {}
          : { hasUncommittedWorktreeSetupChanges: setupCommitStatus }),
      },
    });
  }

  async handleWriteProjectConfigRequest(
    msg: Extract<SessionInboundMessage, { type: "write_project_config_request" }>,
  ): Promise<void> {
    const repoRoot = await this.resolveKnownProjectRoot(msg.repoRoot);
    if (!repoRoot) {
      this.emitProjectConfigWriteFailure(msg, { code: "project_not_found" });
      return;
    }

    this.logger.debug(
      { repoRoot, requestId: msg.requestId, outcome: "write_attempt" },
      "Writing project config",
    );
    const result = await this.projectConfigStore.write({
      repoRoot,
      config: msg.config,
      expectedRevision: msg.expectedRevision,
    });
    if (!result.ok) {
      this.logger.debug(
        { repoRoot, requestId: msg.requestId, outcome: result.error.code },
        "Project config write did not complete",
      );
      this.emitProjectConfigWriteFailure(msg, result.error, repoRoot);
      return;
    }

    this.logger.debug(
      { repoRoot, requestId: msg.requestId, outcome: "written" },
      "Project config written",
    );
    const setupCommitStatus = await this.readSetupCommitStatus(repoRoot, result.config);
    this.host.emit({
      type: "write_project_config_response",
      payload: {
        requestId: msg.requestId,
        repoRoot,
        ok: true,
        config: result.config,
        revision: result.revision,
        ...(setupCommitStatus === null
          ? {}
          : { hasUncommittedWorktreeSetupChanges: setupCommitStatus }),
      },
    });
  }

  private async readSetupCommitStatus(
    repoRoot: string,
    config: Parameters<typeof hasUncommittedWorktreeSetupChanges>[0]["currentConfig"],
  ): Promise<boolean | null> {
    try {
      return await hasUncommittedWorktreeSetupChanges({ repoRoot, currentConfig: config });
    } catch (error) {
      this.logger.debug({ repoRoot, error }, "Could not inspect committed worktree setup");
      return null;
    }
  }

  /** What project settings can offer to add; nothing here is saved or run. */
  private readScriptDiscovery(
    repoRoot: string,
    config: Parameters<typeof hasUncommittedWorktreeSetupChanges>[0]["currentConfig"],
  ) {
    try {
      const allowPreview = !Object.values(config?.scripts ?? {}).some(
        (entry) => entry.type === "service",
      );
      const scripts = discoverProjectScripts(repoRoot, { allowPreview });
      if (Object.keys(scripts).length === 0) return undefined;
      // A script runs only once a person saves it, so none is treated as already added.
      return { scripts, suggestedNames: [] };
    } catch (error) {
      this.logger.debug({ repoRoot, error }, "Could not discover project scripts");
      return undefined;
    }
  }

  private async readPreviewPlan(repoRoot: string, port: number) {
    try {
      return await inspectPreviewLaunch(repoRoot, port);
    } catch (error) {
      this.logger.debug({ repoRoot, error }, "Could not inspect preview configuration");
      return {
        status: "manual" as const,
        reason: "Preview metadata could not be read; inspect the project locally",
      };
    }
  }

  private emitProjectConfigReadFailure(
    msg: Extract<SessionInboundMessage, { type: "read_project_config_request" }>,
    error: ProjectConfigRpcError,
    repoRoot = msg.repoRoot,
  ): void {
    this.host.emit({
      type: "read_project_config_response",
      payload: {
        requestId: msg.requestId,
        repoRoot,
        ok: false,
        error,
      },
    });
  }

  private emitProjectConfigWriteFailure(
    msg: Extract<SessionInboundMessage, { type: "write_project_config_request" }>,
    error: ProjectConfigRpcError,
    repoRoot = msg.repoRoot,
  ): void {
    this.host.emit({
      type: "write_project_config_response",
      payload: {
        requestId: msg.requestId,
        repoRoot,
        ok: false,
        error,
      },
    });
  }

  private async resolveKnownProjectRoot(repoRoot: string): Promise<string | null> {
    const requestedRoot = resolve(repoRoot);
    const projects = await this.projectRegistry.list();
    const activeRoots = new Set(
      projects
        .filter((project) => project.archivedAt === null)
        .map((project) => resolve(project.rootPath)),
    );
    const root = await this.projectConfigStore.resolveRoot(requestedRoot, activeRoots);
    if (!root) return null;
    if (root === requestedRoot) return root;
    // Authorization follows live registry state after alias IO, including archive/removal.
    const current = await this.projectRegistry.list();
    return current.some(
      (project) => project.archivedAt === null && resolve(project.rootPath) === root,
    )
      ? root
      : null;
  }
}
