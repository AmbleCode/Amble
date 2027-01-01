import type pino from "pino";
import { AsyncLocalStorage } from "node:async_hooks";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import type { SessionInboundMessage, SessionOutboundMessage } from "../messages.js";
import { resolveAmbleHomePath } from "../amble-home.js";
import type { PhoneAppState } from "@getpaseo/protocol/phone-app";
import {
  FASTLANE_ACTIONS_REGISTRY_VERSION,
  assertNoProjectLane,
  buildFastlaneActionCommand,
  enrichToolEnvironment,
  getFastlaneAction,
  inspectDesktopRelease,
  inspectRelease,
  inspectWebRelease,
  installStoreTool,
  installWebTool,
  listFastlaneActionCatalog,
  listPublishScripts,
  listPublishScriptSuggestions,
  readCommandPin,
  readSuggestedVersionBump,
  formatPublishCommand,
  withOwnerScript,
  withOwnerVersionBump,
  withoutOwnerScript,
  type OwnerPublishConfig,
  type OwnerPublishScripts,
  type ProjectCodeConsent,
  listScreenshotScaffolds,
  planReleaseFromEnvironment,
  hasDynamicExpoConfig,
  resolveActionUnmetRequirements,
  resolveActionExecutionContext,
  resolveFastlane,
  prepareActionMetadata,
  STORE_SUBMISSION_CODES,
  StoreSubmissionError,
  runDesktopRelease,
  runPublishScript,
  runWebRelease,
  saveAppIdentity,
  saveSigningCredential,
  saveStoreCredential,
  saveWebToken,
  writeStoreCredential,
  summarizeActionValue,
  validateFastlaneActionRequest,
  writeScreenshotScaffold,
  type StoreReleaseEnvironment,
  WebConnections,
  createWebSetupLauncher,
  resolveWebToolLaunch,
  createIosArtifactExportPort as createExportPort,
  type IosArtifactExportRunner,
} from "../../features/store-publishing/store-submission/index.js";
import {
  createConfiguredNativeArtifactExportStorage,
  type IosArtifactExportPort,
  type IosArtifactExportStoragePort,
} from "../../features/native-builds/native-artifact-export/index.js";
import { runNativeCommand } from "../../features/app-development/native-app-preview/index.js";
import { runPhoneApp } from "../../features/store-publishing/phone-app/service.js";
import { createExternalCommandProcessEnv } from "../paseo-env.js";
import type { TerminalManager } from "../../terminal/terminal-manager.js";
import { execCommand } from "../../utils/spawn.js";
import { expandTilde } from "../../utils/path.js";

export interface StoreSubmissionSessionHost {
  emit(msg: SessionOutboundMessage): void;
}

export interface StoreSubmissionSessionOptions {
  allowed?(): boolean;
  /** Amble's own folder for phone notification keys and subscriptions. */
  phoneAppHome?: string;
  /** The running daemon's data home; native build exports are kept in it. */
  daemonHome?: string;
  host: StoreSubmissionSessionHost;
  logger: pino.Logger;
  environment?: StoreReleaseEnvironment;
  /** The Owner's saved publish scripts. Without it nothing from a project can run. */
  ownerScripts?: OwnerPublishScripts;
  /** Owner consent for executing app.config.js/ts during inspection (ADR-0051). */
  projectCodeConsent?: ProjectCodeConsent;
  webSetup?: {
    terminals: Pick<TerminalManager, "createTerminal" | "killTerminal">;
    workspaceForCwd(cwd: string): Promise<string | null>;
    allowed(): boolean;
  };
}

const RELEASE_COMMAND_TIMEOUT_MS = 30 * 60 * 1000;

export function createWebSetupOptions(
  terminals: NonNullable<StoreSubmissionSessionOptions["webSetup"]>["terminals"] | null | undefined,
  options: Omit<NonNullable<StoreSubmissionSessionOptions["webSetup"]>, "terminals">,
): StoreSubmissionSessionOptions["webSetup"] {
  return terminals ? { ...options, terminals } : undefined;
}

function resolveReleaseTool(command: string, env: Record<string, string | undefined>) {
  if (["vercel", "netlify", "railway", "npm", "wrangler", "surge", "flyctl"].includes(command))
    return resolveWebToolLaunch(command, env);
  return { command, args: [] as string[], env };
}

/**
 * COMPAT(storePublishOwnerScripts): added 2026-11-25, remove after 2027-05-25. An older client
 * renders only this list (it replaces host errors with its own text), so the update notice has
 * to be a row. Its id is never saved, so running it executes nothing.
 */
function scriptsForOlderClient(
  scripts: ReturnType<typeof listPublishScripts>,
  suggested: number,
): ReturnType<typeof listPublishScripts> {
  if (scripts.length === 0 && suggested > 0)
    return [
      {
        id: "amble-update-required",
        label: "Update Amble on this device",
        command: "Project scripts now run only after an Owner adds them in Publish → Custom.",
      },
    ];
  return scripts.map((script) =>
    script.needsReview
      ? { ...script, label: `${script.label.slice(0, 150)} (update Amble to review changes)` }
      : script,
  );
}

/** Host-local environment: real process execution, filesystem reads and env vars. */
function createEnvironment(): StoreReleaseEnvironment {
  const toolFs = { exists: existsSync, readDir: (dir: string) => readdirSync(dir) };
  const temporaryDirectories = new Set<string>();
  return {
    async run(command, args, cwd, envOverlay, timeoutMs) {
      // Keep the caller's PATH as the head (for example the packaged fastlane toolchain),
      // then append the well-known tool locations. The daemon's launch PATH may predate a
      // user install; never clobber an overlay the caller supplied.
      const overlayPath = envOverlay?.PATH ?? envOverlay?.Path;
      const tools = enrichToolEnvironment(toolFs, {
        ...process.env,
        ...(overlayPath ? { PATH: overlayPath } : {}),
      });
      try {
        const launch = resolveReleaseTool(command, { ...tools, ...envOverlay });
        const result = await execCommand(launch.command, [...launch.args, ...args], {
          ...(cwd ? { cwd } : {}),
          envOverlay: {
            ANDROID_HOME: tools.ANDROID_HOME,
            ANDROID_SDK_ROOT: tools.ANDROID_SDK_ROOT,
            JAVA_HOME: tools.JAVA_HOME,
            ...envOverlay,
            PATH: launch?.env.PATH ?? tools.PATH,
            Path: launch?.env.PATH ?? tools.PATH,
          },
          // Builds and uploads get the release budget; read-only probes pass their own,
          // much shorter one so a wedged probe cannot hold the request open.
          timeout: timeoutMs ?? RELEASE_COMMAND_TIMEOUT_MS,
          maxBuffer: 16 * 1024 * 1024,
        });
        return { ok: true, stdout: result.stdout, stderr: result.stderr };
      } catch (error) {
        const failure = error as {
          stdout?: string;
          stderr?: string;
          message?: string;
          code?: unknown;
        };
        return {
          ok: false,
          stdout: failure.stdout ?? "",
          stderr: failure.stderr ?? failure.message ?? String(error),
          ...(typeof failure.code === "string" ? { errorCode: failure.code } : {}),
        };
      }
    },
    readTextFile(path) {
      try {
        return readFileSync(path, "utf8");
      } catch {
        return null;
      }
    },
    exists: (path) => existsSync(path),
    realPath: (path) => {
      try {
        return realpathSync.native(path);
      } catch {
        return null;
      }
    },
    env: enrichToolEnvironment(toolFs, process.env),
    join: (...parts) => join(...parts),
    platform: process.platform,
    homeDir: homedir(),
    readDir: (path) => readdirSync(path),
    fileSize: (path) => {
      try {
        return statSync(path).size;
      } catch {
        return null;
      }
    },
    fileMtime: (path) => {
      try {
        return statSync(path).mtimeMs;
      } catch {
        return null;
      }
    },
    ensureDir: (path) => {
      mkdirSync(path, { recursive: true });
    },
    writeStoreCredential,
    // Project identity and generated metadata use their existing separate writers.
    writeTextFile: (path, content) => {
      writeFileSync(path, content, { mode: 0o600 });
    },
    createTextFile: (path, content) => {
      writeFileSync(path, content, { mode: 0o600, flag: "wx" });
    },
    createTemporaryDir: () => {
      const directory = mkdtempSync(join(tmpdir(), "amble-fastlane-"));
      temporaryDirectories.add(directory);
      return directory;
    },
    removeTemporaryDir: (directory) => {
      if (!temporaryDirectories.has(directory))
        throw new Error("Unowned temporary metadata directory");
      rmSync(directory, { recursive: true, force: true });
      temporaryDirectories.delete(directory);
    },
  };
}

/** Reuse the host environment for static agent inspection; callers supply live authority. */
export { createEnvironment as createStoreReleaseEnvironment };

export class StoreSubmissionSession {
  private readonly authorizationScope = new AsyncLocalStorage<() => Promise<void>>();
  private readonly host: StoreSubmissionSessionHost;
  private readonly logger: pino.Logger;
  private readonly environment: StoreReleaseEnvironment;
  private readonly webConnections?: WebConnections;
  private readonly canUseCliAccounts: () => boolean;
  private readonly canExport: () => boolean;
  private readonly phoneAppHome?: string;
  private readonly daemonHome?: string;
  private readonly ownerScripts?: OwnerPublishScripts;
  private readonly projectCodeConsent?: ProjectCodeConsent;

  constructor(options: StoreSubmissionSessionOptions) {
    this.ownerScripts = options.ownerScripts;
    this.projectCodeConsent = options.projectCodeConsent;
    this.host = options.host;
    this.phoneAppHome = options.phoneAppHome;
    this.daemonHome = options.daemonHome;
    this.logger = options.logger;
    this.canExport = () => options.allowed?.() !== false;
    const environment = options.environment ?? createEnvironment();
    const assertAllowed = () => {
      if (options.allowed?.() === false)
        throw new StoreSubmissionError(
          "access_denied",
          "This connection cannot publish on this computer.",
        );
    };
    this.environment = {
      ...environment,
      run: async (...args) => {
        assertAllowed();
        await this.authorizationScope.getStore()?.();
        assertAllowed();
        return environment.run(...args);
      },
      ...(environment.ensureDir
        ? {
            ensureDir: (path: string) => {
              assertAllowed();
              environment.ensureDir!(path);
            },
          }
        : {}),
      ...(environment.writeTextFile
        ? {
            writeTextFile: (path: string, content: string) => {
              assertAllowed();
              environment.writeTextFile!(path, content);
            },
          }
        : {}),
      ...(environment.writeStoreCredential
        ? {
            writeStoreCredential: (cwd: string, fileName: string, content: string) => {
              assertAllowed();
              environment.writeStoreCredential!(cwd, fileName, content);
            },
          }
        : {}),
      ...(environment.createTextFile
        ? {
            createTextFile: (path: string, content: string) => {
              assertAllowed();
              environment.createTextFile!(path, content);
            },
          }
        : {}),
      ...(environment.createTemporaryDir
        ? {
            createTemporaryDir: () => {
              assertAllowed();
              return environment.createTemporaryDir!();
            },
          }
        : {}),
    };
    this.canUseCliAccounts = options.webSetup?.allowed ?? (() => false);
    if (options.webSetup)
      this.webConnections = new WebConnections(
        this.environment,
        createWebSetupLauncher(
          options.webSetup.terminals,
          options.webSetup.workspaceForCwd,
          this.environment.env,
          this.canUseCliAccounts,
        ),
        this.canUseCliAccounts,
      );
  }

  revokeWebSetup(): void {
    this.webConnections?.revoke();
  }
  /** Export-only adapter: the originating Session keeps publishing and process authority. */
  createIosArtifactExportPort(binding: {
    assertAuthorized(): Promise<void>;
    current(): boolean;
    signal: AbortSignal;
    storage?: IosArtifactExportStoragePort;
    /** Configured daemon storage root; not a client path. */
    directory?: string;
    /** Focused host tests may inject the existing owned runner. */
    runOwned?: IosArtifactExportRunner;
  }): IosArtifactExportPort {
    const assertAllowed = async () => {
      if (!this.canExport() || binding.signal.aborted || !binding.current())
        throw new Error("NATIVE_EXPORT_DENIED");
      await this.authorizationScope.getStore()?.();
      await binding.assertAuthorized();
      if (!this.canExport() || binding.signal.aborted || !binding.current())
        throw new Error("NATIVE_EXPORT_DENIED");
    };
    const runOwned: IosArtifactExportRunner = async (input) => {
      await assertAllowed();
      const result = binding.runOwned
        ? await binding.runOwned(input)
        : await runNativeCommand(input.executable, input.args, {
            cwd: input.cwd,
            env: createExternalCommandProcessEnv(input.executable, this.environment.env, input.env),
            signal: AbortSignal.any([binding.signal, input.signal]),
            timeoutMs: input.timeoutMs,
            maxOutputBytes: 4 * 1024 * 1024,
          });
      await assertAllowed();
      return result;
    };
    let port: Promise<IosArtifactExportPort> | undefined;
    const resolve = () =>
      (port ??= (async () => {
        await assertAllowed();
        const storage =
          binding.storage ??
          (await createConfiguredNativeArtifactExportStorage({
            directory:
              binding.directory ??
              defaultNativeExportDirectory(
                this.environment.homeDir ?? homedir(),
                this.daemonHome,
              ),
            homeDir: this.environment.homeDir ?? homedir(),
            check: async (executable, args, context) => {
              const result = await runOwned({
                executable,
                args,
                cwd: context.workspace.root,
                env: this.environment.env,
                signal: context.signal,
                timeoutMs: 15_000,
              });
              if (result.exitCode !== 0) throw new Error("NATIVE_EXPORT_STORAGE_UNAVAILABLE");
              return result.stdout;
            },
          }));
        return createExportPort({ environment: this.environment, storage, runOwned });
      })());
    return {
      inspect: async (context) => {
        await assertAllowed();
        const result = await (await resolve()).inspect(context);
        await assertAllowed();
        return result;
      },
      export: async (context, input) => {
        await assertAllowed();
        const result = await (await resolve()).export(context, input);
        await assertAllowed();
        return result;
      },
    };
  }
  async runAuthorized(
    assertAuthorized: () => Promise<void>,
    operation: () => Promise<void>,
  ): Promise<void> {
    await assertAuthorized();
    return this.authorizationScope.run(assertAuthorized, operation);
  }
  dispose(): void {
    this.webConnections?.dispose();
  }

  /**
   * ADR-0051: executable project configuration runs only when the Owner allowed the exact
   * content shown to them. A request that asks for project code without that consent is
   * refused here, at the host, with a diagnostic code.
   */
  private async projectCodeConsentFor(cwd: string, requested: boolean) {
    const consent = await this.projectCodeConsent?.status(cwd);
    if (!requested) return consent;
    if (!consent || (consent.status !== "granted" && consent.status !== "not-required")) {
      throw new StoreSubmissionError(
        STORE_SUBMISSION_CODES.projectCodeConsentRequired,
        "Publish needs your permission before it can read this project's configuration code.",
        "Open Publish, review the configuration request, and allow it there.",
      );
    }
    return consent;
  }

  /** The environment plus a snapshot of this project's Owner-saved scripts (ADR-0324). */
  private async projectEnvironment(cwd: string): Promise<StoreReleaseEnvironment> {
    const config = await this.ownerScripts?.read(cwd);
    return config ? { ...this.environment, ownerPublishConfig: () => config } : this.environment;
  }

  private emitError(
    request: { type: string; requestId: string },
    error: unknown,
    diagnosticCode?: string,
  ): void {
    const message = error instanceof Error ? error.message : String(error);
    this.logger.error({ err: error, requestType: request.type }, "Store submission failed");
    this.host.emit({
      type: "rpc_error",
      payload: {
        requestId: request.requestId,
        requestType: request.type,
        error: message,
        code: diagnosticCode ?? "store_submission_failed",
      },
    });
  }

  async handleInspectRequest(
    msg: Extract<SessionInboundMessage, { type: "publish.store.inspect.request" }>,
  ): Promise<void> {
    if (!msg.cwd) {
      this.emitError(msg, new Error("A project folder is required to plan a release."));
      return;
    }
    try {
      const cwd = expandTilde(msg.cwd);
      const consent = await this.projectCodeConsentFor(cwd, msg.allowProjectCode === true);
      const environment = await this.projectEnvironment(cwd);
      const result = await inspectRelease(environment, {
        cwd,
        ...(msg.allowProjectCode === true ? { allowProjectCode: true as const } : {}),
        platform: msg.platform,
        sourceChoice: msg.sourceChoice,
        ...(msg.branch ? { branch: msg.branch } : {}),
        ...(msg.androidRelease ? { androidRelease: msg.androidRelease } : {}),
      });
      this.host.emit({
        type: "publish.store.inspect.response",
        payload: {
          ...result,
          ...(consent ? { projectCodeConsent: consent } : {}),
          requestId: msg.requestId,
        },
      });
    } catch (error) {
      this.emitError(msg, error, error instanceof StoreSubmissionError ? error.code : undefined);
    }
  }

  async handleInstallRequest(
    msg: Extract<SessionInboundMessage, { type: "publish.store.install.request" }>,
  ): Promise<void> {
    try {
      const result = await installStoreTool(this.environment, msg.recipeId);
      this.host.emit({
        type: "publish.store.install.response",
        payload: {
          recipeId: msg.recipeId,
          status: result.ok ? "completed" : "failed",
          message: result.ok
            ? "Tool installed. Check again to continue."
            : `Install failed. ${result.stderr.trim().slice(-500) || "See the command output."}`,
          requestId: msg.requestId,
        },
      });
    } catch (error) {
      this.emitError(msg, error);
    }
  }

  async handleCredentialRequest(
    msg: Extract<SessionInboundMessage, { type: "publish.store.credential.request" }>,
  ): Promise<void> {
    // Never log `msg.credential`; only the plain-language result leaves this handler.
    try {
      const env = this.environment;
      if (!env.writeStoreCredential) {
        this.host.emit({
          type: "publish.store.credential.response",
          payload: {
            platform: msg.platform,
            status: "failed",
            message: "This host cannot save credentials to the project.",
            requestId: msg.requestId,
          },
        });
        return;
      }
      const result = saveStoreCredential(
        {
          writeStoreCredential: env.writeStoreCredential,
        },
        { cwd: expandTilde(msg.cwd), platform: msg.platform, credential: msg.credential },
      );
      this.host.emit({
        type: "publish.store.credential.response",
        payload: {
          platform: msg.platform,
          status: result.status,
          message: result.message,
          requestId: msg.requestId,
        },
      });
    } catch (error) {
      this.emitError(msg, error, error instanceof StoreSubmissionError ? error.code : undefined);
    }
  }

  async handleIdentityRequest(
    msg: Extract<SessionInboundMessage, { type: "publish.store.identity.request" }>,
  ): Promise<void> {
    try {
      const env = this.environment;
      if (!env.writeTextFile) {
        this.host.emit({
          type: "publish.store.identity.response",
          payload: {
            platform: msg.platform,
            status: "failed",
            message: "This host cannot write app.json.",
            requestId: msg.requestId,
          },
        });
        return;
      }
      const result = saveAppIdentity(
        {
          join: env.join,
          readTextFile: env.readTextFile,
          writeTextFile: env.writeTextFile,
        },
        { cwd: expandTilde(msg.cwd), platform: msg.platform, identifier: msg.identifier },
      );
      this.host.emit({
        type: "publish.store.identity.response",
        payload: {
          platform: msg.platform,
          status: result.status,
          message: result.message,
          requestId: msg.requestId,
        },
      });
    } catch (error) {
      this.emitError(msg, error);
    }
  }

  private emitAction(
    msg: Extract<SessionInboundMessage, { type: "publish.store.action.request" }>,
    status: "completed" | "failed",
    message: string,
    value?: string,
    diagnostic?: { code: string; nextStep?: string },
  ): void {
    this.host.emit({
      type: "publish.store.action.response",
      payload: {
        target: msg.target,
        actionId: msg.actionId,
        registryVersion: FASTLANE_ACTIONS_REGISTRY_VERSION,
        status,
        message,
        ...(value ? { value } : {}),
        ...(status === "failed"
          ? {
              code: diagnostic?.code ?? STORE_SUBMISSION_CODES.fastlaneFailed,
              ...(diagnostic?.nextStep ? { nextStep: diagnostic.nextStep } : {}),
            }
          : {}),
        requestId: msg.requestId,
      },
    });
  }

  async handleActionRequest(
    msg: Extract<SessionInboundMessage, { type: "publish.store.action.request" }>,
  ): Promise<void> {
    const cwd = expandTilde(msg.cwd);
    let metadata: ReturnType<typeof prepareActionMetadata> = null;
    try {
      if (msg.target !== "mobile") {
        this.emitAction(msg, "failed", "This host has not wired that publish target yet.");
        return;
      }
      const action = getFastlaneAction(msg.actionId);
      const parameters = msg.parameters ?? {};
      // Validate the request before any host probe runs (P43-SEC-04).
      validateFastlaneActionRequest(action, parameters);
      // Never let fastlane load a project-authored lane (P43-SEC-02).
      assertNoProjectLane(this.environment, cwd);
      const context = await resolveActionExecutionContext(
        this.environment,
        cwd,
        action,
        parameters,
      );
      metadata = prepareActionMetadata(this.environment, action.id, parameters);
      const command = buildFastlaneActionCommand(action, parameters, {
        appIdentifier: context.appIdentifier ?? "",
        artifactPath: context.artifactPath,
        credentialsPaths: context.credentialsPaths,
        secretValues: context.secretValues,
        signingRepo: context.signingRepo,
        ...(metadata ? { metadataPath: metadata.path } : {}),
      });
      const fastlane = resolveFastlane({
        env: this.environment.env,
        exists: this.environment.exists,
        join: this.environment.join,
        hostPlatform: this.environment.platform ?? process.platform,
      });
      const result = await this.environment.run(fastlane.command, command.args, cwd, {
        ...fastlane.env,
        ...command.env,
        FASTLANE_SKIP_UPDATE_CHECK: "1",
        FASTLANE_OPT_OUT_USAGE: "1",
        FASTLANE_DISABLE_COLORS: "1",
      });
      if (!result.ok) {
        this.emitAction(
          msg,
          "failed",
          `${action.label} did not finish. Check the tool setup on this computer and try again.`,
          undefined,
          {
            code:
              result.errorCode === "ENOENT"
                ? STORE_SUBMISSION_CODES.fastlaneMissing
                : STORE_SUBMISSION_CODES.fastlaneFailed,
          },
        );
        return;
      }
      // A reporting action exists to answer a question, so send its answer; the client
      // renders process output through its own failure copy, never these raw bytes.
      this.emitAction(
        msg,
        "completed",
        `${action.label} finished.`,
        summarizeActionValue(action.id, result.stdout),
      );
    } catch (error) {
      this.emitAction(
        msg,
        "failed",
        error instanceof StoreSubmissionError
          ? error.message
          : "The release tool did not finish. Check its setup on this computer and try again.",
        undefined,
        error instanceof StoreSubmissionError
          ? { code: error.code, nextStep: error.hint }
          : undefined,
      );
    } finally {
      try {
        metadata?.dispose();
      } catch {
        this.logger.warn("Could not remove temporary release notes");
      }
    }
  }

  async handleActionsListRequest(
    msg: Extract<SessionInboundMessage, { type: "publish.store.actions.list.request" }>,
  ): Promise<void> {
    try {
      // The session already admitted this `cwd`; without one there is no project to
      // report readiness for, and the catalog still describes every action.
      const cwd = msg.cwd ? expandTilde(msg.cwd) : undefined;
      const consent = cwd
        ? await this.projectCodeConsentFor(cwd, msg.allowProjectCode === true)
        : undefined;
      const unmet = cwd
        ? await resolveActionUnmetRequirements(this.environment, cwd, {
            allowProjectCode: msg.allowProjectCode === true,
          })
        : undefined;
      const actions = listFastlaneActionCatalog(unmet);
      if ((msg.catalogVersion ?? 1) < 2)
        for (const entry of actions)
          entry.parameters = entry.parameters.filter((name) => name !== "screenshotPlatform");
      this.host.emit({
        type: "publish.store.actions.list.response",
        payload: {
          registryVersion: FASTLANE_ACTIONS_REGISTRY_VERSION,
          ...(cwd && !msg.allowProjectCode && hasDynamicExpoConfig(this.environment, cwd)
            ? { configurationExecutionRequired: true }
            : {}),
          ...(consent ? { projectCodeConsent: consent } : {}),
          actions,
          requestId: msg.requestId,
        },
      });
    } catch (error) {
      this.emitError(msg, error, error instanceof StoreSubmissionError ? error.code : undefined);
    }
  }

  async handleProjectCodeConsentRequest(
    msg: Extract<SessionInboundMessage, { type: "publish.store.project_code.consent.request" }>,
  ): Promise<void> {
    try {
      if (!this.projectCodeConsent)
        throw new StoreSubmissionError(
          STORE_SUBMISSION_CODES.projectCodeConsentRequired,
          "This computer cannot record configuration consent for Publish.",
        );
      const result = await this.projectCodeConsent.grant(expandTilde(msg.cwd), msg.configHash);
      this.host.emit({
        type: "publish.store.project_code.consent.response",
        payload: {
          ...result,
          message:
            result.status === "saved"
              ? "Publish can read this project's configuration."
              : "The configuration changed after you reviewed it. Read it again.",
          requestId: msg.requestId,
        },
      });
    } catch (error) {
      this.emitError(msg, error, error instanceof StoreSubmissionError ? error.code : undefined);
    }
  }

  async handleSigningCredentialRequest(
    msg: Extract<SessionInboundMessage, { type: "publish.store.signing_credential.request" }>,
  ): Promise<void> {
    try {
      const env = this.environment;
      if (!env.writeStoreCredential) {
        this.host.emit({
          type: "publish.store.signing_credential.response",
          payload: {
            kind: msg.kind,
            status: "failed",
            message: "This host cannot save credentials to the project.",
            requestId: msg.requestId,
          },
        });
        return;
      }
      const result = saveSigningCredential(
        {
          writeStoreCredential: env.writeStoreCredential,
        },
        { cwd: expandTilde(msg.cwd), kind: msg.kind, credential: msg.credential },
      );
      this.host.emit({
        type: "publish.store.signing_credential.response",
        payload: {
          kind: msg.kind,
          status: result.status,
          message: result.message,
          requestId: msg.requestId,
        },
      });
    } catch (error) {
      this.emitError(msg, error, error instanceof StoreSubmissionError ? error.code : undefined);
    }
  }

  async handleScriptListRequest(
    msg: Extract<SessionInboundMessage, { type: "publish.script.list.request" }>,
  ): Promise<void> {
    try {
      const cwd = expandTilde(msg.cwd);
      const config = await this.ownerScripts?.read(cwd);
      const environment = await this.projectEnvironment(cwd);
      const scripts = listPublishScripts(environment, cwd);
      const suggestions = listPublishScriptSuggestions(environment, cwd);
      const current = msg.includeOwnerScripts === true;
      this.host.emit({
        type: "publish.script.list.response",
        payload: {
          scripts: current ? scripts : scriptsForOlderClient(scripts, suggestions.length),
          ...(current
            ? { owner: this.ownerScriptState(environment, cwd, config, suggestions) }
            : {}),
          requestId: msg.requestId,
        },
      });
    } catch (error) {
      this.emitError(msg, error, error instanceof StoreSubmissionError ? error.code : undefined);
    }
  }

  private ownerScriptState(
    environment: StoreReleaseEnvironment,
    cwd: string,
    config: OwnerPublishConfig | undefined,
    suggestions: ReturnType<typeof listPublishScriptSuggestions>,
  ) {
    const wire = (program: string, args: string[], credentials: boolean) => ({
      program,
      args,
      command: formatPublishCommand(program, args),
      credentials,
    });
    const saved = config?.versionBump ?? null;
    const suggested = readSuggestedVersionBump(environment, cwd);
    return {
      canEdit: this.ownerScripts?.isOwner() === true,
      suggestions,
      versionStep:
        saved?.mode === "command"
          ? {
              mode: saved.mode,
              command: wire(saved.program, saved.args, saved.credentials),
              ...(readCommandPin(environment, cwd, saved.program) !== saved.pin
                ? { needsReview: true }
                : {}),
            }
          : saved,
      versionStepSuggestion:
        suggested &&
        suggested.command.length <= 500 &&
        formatPublishCommand(suggested.command, suggested.args).length <= 2000
          ? wire(suggested.command, suggested.args, suggested.credentials)
          : null,
    };
  }

  /** Owner only: define, change or remove what Publish may run for this project. */
  async handleScriptChangeRequest(
    msg: Extract<
      SessionInboundMessage,
      {
        type:
          | "publish.script.save.request"
          | "publish.script.delete.request"
          | "publish.script.version_step.request";
      }
    >,
  ): Promise<void> {
    const type = msg.type.replace(/request$/, "response") as
      | "publish.script.save.response"
      | "publish.script.delete.response"
      | "publish.script.version_step.response";
    try {
      if (!this.ownerScripts)
        throw new StoreSubmissionError(
          STORE_SUBMISSION_CODES.scriptStorage,
          "This computer cannot save publish scripts.",
        );
      const cwd = expandTilde(msg.cwd);
      let scriptId = msg.type === "publish.script.delete.request" ? msg.scriptId : undefined;
      await this.ownerScripts.update(cwd, (config) => {
        if (msg.type === "publish.script.delete.request")
          return withoutOwnerScript(config, msg.scriptId);
        if (msg.type === "publish.script.version_step.request")
          return withOwnerVersionBump(this.environment, cwd, config, msg);
        const saved = withOwnerScript(this.environment, cwd, config, msg);
        scriptId = saved.scriptId;
        return saved.config;
      });
      this.host.emit({
        type,
        payload: {
          status: "saved",
          message: "Saved on this computer.",
          ...(scriptId ? { scriptId } : {}),
          requestId: msg.requestId,
        },
      });
    } catch (error) {
      const known = error instanceof StoreSubmissionError;
      if (!known) this.logger.error({ err: error, requestType: msg.type }, "Script change failed");
      this.host.emit({
        type,
        payload: {
          status: "failed",
          message: known ? error.message : "Could not save the change on this computer.",
          diagnosticCode: known ? error.code : STORE_SUBMISSION_CODES.scriptStorage,
          requestId: msg.requestId,
        },
      });
    }
  }

  async handleScriptRunRequest(
    msg: Extract<SessionInboundMessage, { type: "publish.script.run.request" }>,
  ): Promise<void> {
    const cwd = expandTilde(msg.cwd);
    try {
      const environment = await this.projectEnvironment(cwd);
      const result = await runPublishScript(environment, { cwd, scriptId: msg.scriptId });
      this.host.emit({
        type: "publish.script.run.response",
        payload: {
          scriptId: msg.scriptId,
          status: result.ok ? "completed" : "failed",
          message: result.ok
            ? "Script finished."
            : `Script failed. ${result.stderr.trim().slice(-500) || "See the output."}`,
          ...(result.ok ? {} : { diagnosticCode: STORE_SUBMISSION_CODES.scriptFailed }),
          requestId: msg.requestId,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.host.emit({
        type: "publish.script.run.response",
        payload: {
          scriptId: msg.scriptId,
          status: "failed",
          message,
          diagnosticCode:
            error instanceof StoreSubmissionError
              ? error.code
              : STORE_SUBMISSION_CODES.scriptFailed,
          requestId: msg.requestId,
        },
      });
    }
  }

  async handleDesktopInspectRequest(
    msg: Extract<SessionInboundMessage, { type: "publish.desktop.inspect.request" }>,
  ): Promise<void> {
    try {
      const cwd = expandTilde(msg.cwd);
      const inspection = inspectDesktopRelease(await this.projectEnvironment(cwd), cwd);
      this.host.emit({
        type: "publish.desktop.inspect.response",
        payload: { ...inspection, requestId: msg.requestId },
      });
    } catch (error) {
      this.emitError(msg, error);
    }
  }

  async handleDesktopRunRequest(
    msg: Extract<SessionInboundMessage, { type: "publish.desktop.run.request" }>,
  ): Promise<void> {
    const cwd = expandTilde(msg.cwd);
    try {
      const result = await runDesktopRelease(await this.projectEnvironment(cwd), cwd, {
        ...(msg.targets ? { targets: msg.targets } : {}),
        ...(msg.signing ? { signing: msg.signing } : {}),
        ...(msg.destination ? { destination: msg.destination } : {}),
      });
      const local = msg.destination === "local";
      let completedMessage = "Desktop release finished.";
      if (local) {
        completedMessage =
          result.artifacts.length > 0
            ? `Installers built in ${result.outputDir}.`
            : `Build finished. Check ${result.outputDir} for installers.`;
      }
      this.host.emit({
        type: "publish.desktop.run.response",
        payload: {
          status: result.ok ? "completed" : "failed",
          message: result.ok
            ? completedMessage
            : `Desktop release failed. ${result.stderr.trim().slice(-500) || "See the output."}`,
          artifacts: result.artifacts,
          outputDir: result.outputDir,
          requestId: msg.requestId,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.host.emit({
        type: "publish.desktop.run.response",
        payload: { status: "failed", message, requestId: msg.requestId },
      });
    }
  }

  async handleWebInspectRequest(
    msg: Extract<SessionInboundMessage, { type: "publish.web.inspect.request" }>,
  ): Promise<void> {
    try {
      const cwd = expandTilde(msg.cwd);
      const connection = msg.includeCliConnection === true && this.canUseCliAccounts();
      const providers = await inspectWebRelease(this.environment, cwd, {
        cliConnection: connection,
        catalog: msg.providerCatalog,
      });
      if (connection && !this.canUseCliAccounts())
        throw new StoreSubmissionError(
          STORE_SUBMISSION_CODES.webSetupDenied,
          "Provider setup access changed. Reconnect and check again.",
        );
      if (connection)
        for (const provider of providers) {
          const setup = this.webConnections?.state(cwd, provider.id);
          if (setup) Object.assign(provider, { setup });
        }
      this.host.emit({
        type: "publish.web.inspect.response",
        payload: { providers, requestId: msg.requestId },
      });
    } catch (error) {
      this.emitError(msg, error, error instanceof StoreSubmissionError ? error.code : undefined);
    }
  }

  async handleWebTokenRequest(
    msg: Extract<SessionInboundMessage, { type: "publish.web.token.request" }>,
  ): Promise<void> {
    try {
      const result = saveWebToken(this.environment, {
        cwd: expandTilde(msg.cwd),
        provider: msg.provider,
        token: msg.token,
      });
      this.host.emit({
        type: "publish.web.token.response",
        payload: { provider: msg.provider, ...result, requestId: msg.requestId },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.host.emit({
        type: "publish.web.token.response",
        payload: {
          provider: msg.provider,
          status: "failed",
          message:
            error instanceof StoreSubmissionError &&
            error.code === STORE_SUBMISSION_CODES.credentialStorageUnsafe
              ? `${error.code}: ${message}`
              : message,
          requestId: msg.requestId,
        },
      });
    }
  }

  async handleWebInstallRequest(
    msg: Extract<SessionInboundMessage, { type: "publish.web.install.request" }>,
  ): Promise<void> {
    try {
      const result = await installWebTool(this.environment, {
        cwd: expandTilde(msg.cwd),
        provider: msg.provider,
        recipeId: msg.recipeId,
      });
      this.host.emit({
        type: "publish.web.install.response",
        payload: {
          provider: msg.provider,
          recipeId: msg.recipeId,
          ...result,
          requestId: msg.requestId,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.host.emit({
        type: "publish.web.install.response",
        payload: {
          provider: msg.provider,
          recipeId: msg.recipeId,
          status: "failed",
          message,
          requestId: msg.requestId,
        },
      });
    }
  }

  async handleWebRunRequest(
    msg: Extract<SessionInboundMessage, { type: "publish.web.run.request" }>,
  ): Promise<void> {
    const cwd = expandTilde(msg.cwd);
    try {
      if (msg.useCliConnection && !this.canUseCliAccounts())
        throw new StoreSubmissionError(
          STORE_SUBMISSION_CODES.webSetupDenied,
          "CLI account publishing requires current publishing and workspace access.",
        );
      const result = await runWebRelease(this.environment, {
        cwd,
        provider: msg.provider,
        useCliConnection: msg.useCliConnection === true,
        ...(msg.useCliConnection ? { authorize: this.canUseCliAccounts } : {}),
      });
      let message =
        "Deployment failed. Check the provider setup and deployment logs on this computer.";
      if (result.ok) {
        message = result.url
          ? `Deployment finished: ${result.url}`
          : "Deployment finished. Check the provider dashboard for the public URL.";
      }
      this.host.emit({
        type: "publish.web.run.response",
        payload: {
          provider: msg.provider,
          status: result.ok ? "completed" : "failed",
          message,
          url: result.url,
          ...(!result.ok ? { diagnosticCode: STORE_SUBMISSION_CODES.webDeployFailed } : {}),
          requestId: msg.requestId,
        },
      });
    } catch (error) {
      const message =
        error instanceof StoreSubmissionError
          ? error.message
          : "Deployment failed. Check the provider setup on this computer and try again.";
      this.host.emit({
        type: "publish.web.run.response",
        payload: {
          provider: msg.provider,
          status: "failed",
          message,
          url: null,
          diagnosticCode:
            error instanceof StoreSubmissionError
              ? error.code
              : STORE_SUBMISSION_CODES.webDeployFailed,
          requestId: msg.requestId,
        },
      });
    }
  }

  async handlePhoneAppRequest(
    msg: Extract<SessionInboundMessage, { type: "publish.web.phone.request" }>,
  ): Promise<void> {
    const emit = (ok: boolean, message: string, state?: PhoneAppState) =>
      this.host.emit({
        type: "publish.web.phone.response",
        payload: { requestId: msg.requestId, ok, message, ...(state ? { state } : {}) },
      });
    try {
      if (!this.phoneAppHome) throw new Error("Put on my phone is unavailable on this computer.");
      const result = await runPhoneApp(
        {
          home: this.phoneAppHome,
          assertAllowed: () => {
            if (!this.canExport())
              throw new Error("This connection cannot publish on this computer.");
          },
          install: async (cwd, packageName) =>
            (
              await this.environment.run(
                "npm",
                ["install", "--save-dev", "--ignore-scripts", packageName],
                cwd,
              )
            ).ok,
        },
        expandTilde(msg.cwd),
        msg.operation,
      );
      emit(true, result.message, result.state);
    } catch (error) {
      this.logger.warn({ action: msg.operation.action }, "Put on my phone request failed");
      emit(false, error instanceof Error ? error.message : "Put on my phone failed.");
    }
  }

  async handleWebSetupRequest(
    msg: Extract<SessionInboundMessage, { type: "publish.web.setup.request" }>,
  ): Promise<void> {
    try {
      if (!this.webConnections)
        throw new StoreSubmissionError(
          STORE_SUBMISSION_CODES.notReady,
          "Provider setup is unavailable on this computer.",
        );
      const state = await this.webConnections.execute({
        cwd: expandTilde(msg.cwd),
        provider: msg.provider,
        action: msg.action,
      });
      this.host.emit({
        type: "publish.web.setup.response",
        payload: {
          provider: msg.provider,
          status: state?.status ?? "cancelled",
          terminalId: state?.terminalId ?? null,
          ...(state?.diagnosticCode ? { diagnosticCode: state.diagnosticCode } : {}),
          message:
            state?.status === "running"
              ? "Complete the provider setup below. Browser sign-in opens on the publishing computer."
              : "Provider setup closed. Check the connection again.",
          requestId: msg.requestId,
        },
      });
    } catch (error) {
      this.host.emit({
        type: "publish.web.setup.response",
        payload: {
          provider: msg.provider,
          status: "failed",
          terminalId: null,
          message:
            "Could not start provider setup. Check the CLI installation and publishing access, then try again.",
          diagnosticCode:
            error instanceof StoreSubmissionError
              ? error.code
              : STORE_SUBMISSION_CODES.webSetupFailed,
          requestId: msg.requestId,
        },
      });
    }
  }

  async handleScaffoldInspectRequest(
    msg: Extract<SessionInboundMessage, { type: "publish.scaffold.inspect.request" }>,
  ): Promise<void> {
    try {
      const items = listScreenshotScaffolds(this.environment, expandTilde(msg.cwd));
      this.host.emit({
        type: "publish.scaffold.inspect.response",
        payload: { items, requestId: msg.requestId },
      });
    } catch (error) {
      this.emitError(msg, error);
    }
  }

  async handleScaffoldWriteRequest(
    msg: Extract<SessionInboundMessage, { type: "publish.scaffold.write.request" }>,
  ): Promise<void> {
    try {
      const result = writeScreenshotScaffold(this.environment, {
        cwd: expandTilde(msg.cwd),
        scaffoldId: msg.scaffoldId,
      });
      this.host.emit({
        type: "publish.scaffold.write.response",
        payload: {
          scaffoldId: msg.scaffoldId,
          status: result.status,
          message: result.message,
          requestId: msg.requestId,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.host.emit({
        type: "publish.scaffold.write.response",
        payload: {
          scaffoldId: msg.scaffoldId,
          status: "failed",
          message,
          requestId: msg.requestId,
        },
      });
    }
  }

  async handleReleaseRequest(
    msg: Extract<SessionInboundMessage, { type: "publish.store.release.request" }>,
  ): Promise<void> {
    if (!msg.cwd) {
      this.emitError(msg, new Error("A project folder is required to make a release."));
      return;
    }
    const cwd = expandTilde(msg.cwd);
    try {
      const { plan } = await planReleaseFromEnvironment(
        await this.projectEnvironment(cwd),
        {
          cwd,
          platform: msg.platform,
          sourceChoice: msg.sourceChoice,
          ...(msg.branch ? { branch: msg.branch } : {}),
          ...(msg.androidRelease ? { androidRelease: msg.androidRelease } : {}),
        },
        { allowProjectCode: true },
      );
      if (plan.status !== "ready") {
        this.host.emit({
          type: "publish.store.release.response",
          payload: {
            platform: msg.platform,
            status: "failed",
            message: `${plan.reason} ${plan.nextStep}`,
            requestId: msg.requestId,
          },
        });
        return;
      }

      // The release path also runs `fastlane supply`; a project lane must not load there
      // either (P43-SEC-09).
      assertNoProjectLane(this.environment, cwd);

      for (const step of plan.steps) {
        for (const command of step.commands) {
          const commandCwd = command.cwd ? this.environment.join(cwd, command.cwd) : cwd;
          const result = await this.environment.run(
            command.command,
            command.args,
            commandCwd,
            command.env,
          );
          if (!result.ok) {
            this.host.emit({
              type: "publish.store.release.response",
              payload: {
                platform: msg.platform,
                status: "failed",
                message: `${step.title} failed. ${result.stderr.trim().slice(-500)}`,
                requestId: msg.requestId,
              },
            });
            return;
          }
        }
      }

      this.host.emit({
        type: "publish.store.release.response",
        payload: {
          platform: msg.platform,
          status: "completed",
          message:
            msg.platform === "android"
              ? `Release uploaded to Google Play ${msg.androidRelease?.track ?? "internal"} track as ${msg.androidRelease?.releaseStatus ?? "draft"}. Check the store for processing.`
              : "Release uploaded to App Store Connect. Check the store for processing.",
          ...(msg.platform === "android"
            ? {
                androidRelease: msg.androidRelease ?? {
                  track: "internal" as const,
                  releaseStatus: "draft" as const,
                },
              }
            : {}),
          requestId: msg.requestId,
        },
      });
    } catch (error) {
      this.emitError(msg, error);
    }
  }
}

/**
 * `native-exports` in the daemon home, or the `.paseo` folder an earlier build already used for
 * them. Never a folder that would create the default home beside the one in use.
 */
export function defaultNativeExportDirectory(
  home: string,
  daemonHome: string = resolveAmbleHomePath(),
): string {
  // COMPAT(amble-project-folder): remove the `.paseo` fallback after 2027-06-30.
  const legacy = join(home, ".paseo", "native-exports");
  return existsSync(legacy) ? legacy : join(daemonHome, "native-exports");
}
