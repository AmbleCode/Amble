import { createHash } from "node:crypto";
import type { LocalPublishManager } from "../local-publish/index.js";
import {
  assertNoProjectLane,
  getFastlaneAction,
  inspectDesktopRelease,
  inspectRelease,
  inspectWebRelease,
  listFastlaneActionCatalog,
  listPublishScripts,
  listPublishScriptSuggestions,
  resolveActionUnmetRequirements,
  validateFastlaneActionRequest,
  type OwnerPublishConfig,
  type StoreReleaseEnvironment,
} from "../store-submission/index.js";
import {
  AgentPublishError,
  assertPublishAccess,
  type AgentPublishAccess,
  type AgentPublishInspection,
  type AgentPublishOperations,
  type AgentPublishSelection,
} from "./contracts.js";

const LIMITATIONS = [
  "Inspection is not approval or destination availability verification.",
  "Saved mobile source is client-local and unavailable to this host API. Select a source explicitly or use Publish.",
  "Installation, login, signing setup and release execution remain in Publish.",
];
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

/** Strip every writer and permit only the existing owners' fixed local probes. */
function inspectionEnvironment(
  environment: StoreReleaseEnvironment,
  access: AgentPublishAccess,
  signal?: AbortSignal,
): StoreReleaseEnvironment {
  const gitReads = new Set(
    [
      ["rev-parse", "--abbrev-ref", "HEAD"],
      ["branch", "-a", "--format=%(refname:short)"],
      ["remote", "get-url", "origin"],
      ["status", "--porcelain", "--", ".", ":(exclude).amble", ":(exclude).lyre"],
      ["rev-list", "--count", "@{u}..HEAD"],
      ["remote"],
      ["diff", "--cached", "--name-only", "--no-relative", "--diff-filter=U", "--"],
    ].map((args) => JSON.stringify(args)),
  );
  return {
    readTextFile: environment.readTextFile,
    exists: environment.exists,
    join: environment.join,
    env: environment.env,
    platform: environment.platform,
    homeDir: environment.homeDir,
    readDir: environment.readDir,
    realPath: environment.realPath,
    async run(command, args, cwd, overlay, timeout) {
      await assertPublishAccess(access, signal);
      const version =
        args.length === 1 &&
        (["--version", "-version"].includes(args[0]!) ||
          (command === "flyctl" && args[0] === "version"));
      if (!version && !(command === "git" && gitReads.has(JSON.stringify(args))))
        throw new AgentPublishError("AGENT_PUBLISH_PROBE_DENIED");
      const result = await environment.run(
        command,
        args,
        cwd,
        overlay,
        Math.min(timeout ?? 15_000, 15_000),
      );
      await assertPublishAccess(access, signal);
      return result;
    },
  };
}

/** Real feature owners; no project-code, CLI-account, hardware or release probes. */
export function createAgentPublishOperations(options: {
  environment: StoreReleaseEnvironment;
  localPublish?: Pick<LocalPublishManager, "manage">;
  /** Read only. Agent tools have no way to add or change a publish script (ADR-0324). */
  readOwnerScripts?(cwd: string): Promise<OwnerPublishConfig>;
}): AgentPublishOperations {
  return {
    async inspect(access, selection, signal) {
      await assertPublishAccess(access, signal);
      const cwd = access.cwd;
      const saved = await options.readOwnerScripts?.(cwd);
      const env: StoreReleaseEnvironment = {
        ...inspectionEnvironment(options.environment, access, signal),
        ...(saved ? { ownerPublishConfig: () => saved } : {}),
      };
      const result = (
        readiness: AgentPublishInspection["readiness"],
        details: Record<string, unknown>,
        limitations: string[] = [],
      ): AgentPublishInspection => ({
        readiness,
        details,
        limitations: [...LIMITATIONS, ...limitations],
      });
      const scripts = () =>
        listPublishScripts(env, cwd).map(({ id, label, command }) => ({
          id,
          label,
          declarationDigest: digest(command),
        }));
      const local = async () => {
        if (!options.localPublish) return null;
        await assertPublishAccess(access, signal);
        const { snapshot } = await options.localPublish.manage({
          operation: "inspect",
          workspaceId: access.workspaceId,
        });
        return {
          revision: snapshot.revision,
          apps: snapshot.apps.map((app) => ({
            appId: app.config.appId,
            name: app.config.name,
            mode: app.config.mode,
            revision: app.revision,
            configurationDigest: digest(app.config),
            currentReleaseId: app.currentReleaseId,
            serving: app.serving,
            lastBuild: app.lastBuild,
          })),
        };
      };
      const actions = () => listFastlaneActionCatalog();
      let inspected: AgentPublishInspection;
      if (!selection) {
        const desktop = inspectDesktopRelease(env, cwd);
        inspected = result(
          "unknown",
          {
            mobile: {
              platforms: ["ios", "android"],
              sourceRequired: true,
              savedSource: "client-local-unavailable",
            },
            desktop: {
              status: desktop.status,
              hostPlatform: desktop.hostPlatform,
              targets: desktop.targets,
              publish: desktop.publish,
            },
            web: await inspectWebRelease(env, cwd, { catalog: 2 }),
            custom: scripts(),
            customNotAdded: listPublishScriptSuggestions(env, cwd).filter(
              (suggestion) => suggestion.status === "new",
            ).length,
            local: await local(),
            fastlane: actions(),
          },
          [
            "Catalog readiness has not been checked. Web CLI accounts and external destinations have not been probed.",
          ],
        );
      } else inspected = await inspectSelection(selection);
      await assertPublishAccess(access, signal);
      return inspected;

      async function inspectSelection(
        selected: AgentPublishSelection,
      ): Promise<AgentPublishInspection> {
        switch (selected.target) {
          case "mobile":
            return inspectMobileSelection(selected);
          case "desktop":
            return inspectDesktopSelection(selected);
          case "web":
            return inspectWebSelection(selected);
          case "custom":
            return inspectCustomSelection(selected);
          case "local":
            return inspectLocalSelection(selected);
          case "fastlane":
            return inspectFastlaneSelection(selected);
        }
      }

      async function inspectMobileSelection(
        selected: Extract<AgentPublishSelection, { target: "mobile" }>,
      ): Promise<AgentPublishInspection> {
        assertNoProjectLane(env, cwd);
        const plan = await inspectRelease(env, {
          cwd,
          platform: selected.platform,
          sourceChoice: selected.source.choice,
          ...(selected.source.choice === "branch" ? { branch: selected.source.branch } : {}),
          ...(selected.androidRelease ? { androidRelease: selected.androidRelease } : {}),
        });
        const branchAvailable =
          selected.source.choice !== "branch" ||
          selected.source.branch === plan.source.branch ||
          Boolean(plan.source.branches?.includes(selected.source.branch));
        const differentBranch =
          selected.source.choice === "branch" && selected.source.branch !== plan.source.branch;
        let readiness: AgentPublishInspection["readiness"] = "ready";
        if (plan.status !== "ready" || !branchAvailable) readiness = "blocked";
        else if (differentBranch) readiness = "unknown";
        return result(readiness, { plan, branchAvailable }, [
          "Readiness is based on static configuration and bounded local tool probes. Executable Expo configuration is never evaluated here.",
          ...(differentBranch
            ? [
                "Inspection reads the current workspace; the selected branch's configuration must be checked in Publish before release.",
              ]
            : []),
        ]);
      }

      function inspectDesktopSelection(
        selected: Extract<AgentPublishSelection, { target: "desktop" }>,
      ): AgentPublishInspection {
        const desktopInspection = inspectDesktopRelease(env, cwd);
        const unsupported = selected.targets.filter(
          (target) =>
            !desktopInspection.targets.some((entry) => entry.id === target && entry.supported),
        );
        const missingDestination =
          selected.destination === "upload" &&
          !desktopInspection.publish.provider &&
          !desktopInspection.publish.opaque;
        return result(
          desktopInspection.status !== "ready" || unsupported.length > 0 || missingDestination
            ? "blocked"
            : "unknown",
          {
            status: desktopInspection.status,
            reason: desktopInspection.reason,
            nextStep: desktopInspection.nextStep,
            hostPlatform: desktopInspection.hostPlatform,
            targets: desktopInspection.targets,
            signing: desktopInspection.signing,
            publish: desktopInspection.publish,
            unsupported,
            missingDestination,
            scripts: desktopInspection.scripts?.map(({ id, label, command }) => ({
              id,
              label,
              declarationDigest: digest(command),
            })),
          },
          [
            "A readable builder configuration does not prove its toolchain, signing or destination is ready. Declared desktop commands use their Custom owner.",
          ],
        );
      }

      async function inspectWebSelection(
        selected: Extract<AgentPublishSelection, { target: "web" }>,
      ): Promise<AgentPublishInspection> {
        const provider = (await inspectWebRelease(env, cwd, { catalog: 2 })).find(
          (entry) => entry.id === selected.provider,
        )!;
        return result(
          provider.id === "replit" || !provider.cliInstalled ? "blocked" : "unknown",
          { provider },
          [
            "Host-local CLI account status is unprobed; token-only readiness does not establish whether an existing CLI login can deploy. Check the current account and linked destination in Publish.",
          ],
        );
      }

      function inspectCustomSelection(
        selected: Extract<AgentPublishSelection, { target: "custom" }>,
      ): AgentPublishInspection {
        const script = scripts().find((entry) => entry.id === selected.scriptId);
        return result(script ? "unknown" : "blocked", { script: script ?? null }, [
          "The saved command's effects and output must be reviewed in Publish; a completed command cannot prove publication.",
          "Only scripts an Owner added in Publish can run. Project files only suggest them.",
        ]);
      }

      async function inspectLocalSelection(
        selected: Extract<AgentPublishSelection, { target: "local" }>,
      ): Promise<AgentPublishInspection> {
        const snapshot = await local();
        const app = snapshot?.apps.find((entry) => entry.appId === selected.appId);
        return result(
          app ? "unknown" : "blocked",
          { available: snapshot !== null, app: app ?? null },
          [
            "Existing lastBuild and serving facts describe the local owner only. They do not establish a newly prepared build or public hosting.",
          ],
        );
      }

      async function inspectFastlaneSelection(
        selected: Extract<AgentPublishSelection, { target: "fastlane" }>,
      ): Promise<AgentPublishInspection> {
        const action = getFastlaneAction(selected.actionId);
        validateFastlaneActionRequest(action, selected.parameters);
        assertNoProjectLane(env, cwd);
        const unmet = await resolveActionUnmetRequirements(env, cwd, { probeHostTools: false });
        const catalogEntry = listFastlaneActionCatalog(unmet).find(
          (candidate) => candidate.id === selected.actionId,
        )!;
        return result(catalogEntry.unmet ? "blocked" : "unknown", { action: catalogEntry }, [
          "Static prerequisites only: tool availability, target/device readiness, account state and parameter-specific artifact checks remain with Release tools. No action has run.",
        ]);
      }
    },
  };
}
