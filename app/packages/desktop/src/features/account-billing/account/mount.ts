import { createAccountListSyncHandler } from "./list-sync-handler.js";
import {
  desktopHostDistribution,
  assertHostOperation,
} from "../../host-presence/mac-app-store/index.js";
import { createAccountUsageHandler } from "./usage-handler.js";
import { createAccountCloudWorkspacesHandler } from "./cloud-workspaces-handler.js";
import { createCloudWorkspacesTransport } from "@getpaseo/client/cloud-workspaces";
import { resolveCloudControlOrigin } from "./cloud-control-origin.js";
import { createAccountVerificationHandler } from "./verification-handler.js";
import { createPeopleHandler } from "./teams-people-handler.js";
import { createOrganizationHandler } from "./organization-handler.js";
import { createTeamProofHandler } from "./team-proof-handler.js";
import { createConversationSharesHandler } from "./conversation-shares-handler.js";
import { createConversationSharesTransport } from "@getpaseo/client/conversation-shares";
import {
  app,
  ipcMain,
  safeStorage,
  shell,
  type IpcMainInvokeEvent,
  type WebContents,
} from "electron";
import log from "electron-log/main";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import {
  createSupabaseAuthClient,
  createPeopleTransport,
  createOrganizationTransport,
  createTeamProofIssuer,
  createAccountListSyncTransport,
  createAccountUsageTransport,
  createAccountVerificationTransport,
  createAccountDeletionTransport,
  createAccountHostProofIssuer,
  createBillingTransport,
  createHostDirectoryTransport,
  createManagedVoiceTransport,
  type SupabaseAuthClient,
} from "../../../integrations/supabase/index.js";
import { AccountController } from "./controller.js";
import { createAccountStorage, AccountStorageError } from "./storage.js";
import { createAccountHostIdentityStorage } from "./host-identities.js";
import { createAccountSignInMethodStorage } from "./sign-in-method.js";
import {
  createAccountBillingHandler,
  createAccountHandler,
  createAccountPasswordHandler,
} from "./handlers.js";
import { createAccountBrowserFlow } from "./browser-flow.js";
import { createPreviewEntitlementSync } from "./preview-entitlement.js";
import { startAccountBackgroundRefresh } from "./background-refresh.js";
import { requestLocalOwner } from "../../../daemon/local-owner-http.js";
import { createAccountDeletionController } from "./deletion.js";
import { createDeletionReceiptStorage } from "./deletion-storage.js";
import { registerSafetyReportingIpc } from "../../safety/safety-reporting/index.js";
import { createHostAccountBindingSync } from "./host-binding.js";
import { createAccountDeviceRemovalWatch } from "./device-removal.js";
import { createPendingSignOutStore } from "./pending-sign-out.js";
import { createHostDirectorySync } from "./directory-sync.js";
import { createHostDirectoryReader } from "./directory-reader.js";
import { createHostDirectoryHandler } from "./directory-handler.js";
import { createAccountHostAdmission } from "./host-admission.js";
import { hostDirectoryEnabled } from "./host-directory-config.js";
import { createManagedVoiceSync } from "./managed-voice.js";
import { createManagedAiAuthorizationSync } from "./managed-ai.js";
import { createAccountEncryption } from "./electron-encryption.js";

export interface AccountIpcOptions {
  /** A browser provider sign-in connected; the owner raises the app window. */
  onProviderSignedIn?(): void;
  onSignOut?(): Promise<void>;
}

interface ResolvedAccountClient {
  client: SupabaseAuthClient | null;
  config: { projectUrl: string; publishableKey: string } | null;
}

/** Resolve the public account configuration; invalid or absent settings stay unavailable. */
function resolveAccountClient(): ResolvedAccountClient {
  try {
    // The existing build step includes only these two public Supabase settings.
    const file = path.resolve(__dirname, "../../../marketplace-public.json");
    const explicitEnvironment =
      !app.isPackaged &&
      (process.env.SUPABASE_URL !== undefined ||
        process.env.SUPABASE_PUBLISHABLE_KEY !== undefined);
    if (!explicitEnvironment && statSync(file).size > 4096)
      throw new Error("ACCOUNT_SETUP_REQUIRED");
    const config: { url?: string; publishableKey?: string } | null = explicitEnvironment
      ? { url: process.env.SUPABASE_URL, publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY }
      : JSON.parse(readFileSync(file, "utf8"));
    if (config?.url && config?.publishableKey)
      return {
        client: createSupabaseAuthClient({
          projectUrl: config.url,
          publishableKey: config.publishableKey,
        }),
        config: { projectUrl: config.url, publishableKey: config.publishableKey },
      };
  } catch {
    /* Invalid or absent public configuration leaves accounts unavailable. */
  }
  return { client: null, config: null };
}

function bindAppleSubscriptionReconciliation(
  client: SupabaseAuthClient | null,
): SupabaseAuthClient["reconcileAppleSubscription"] {
  return client?.reconcileAppleSubscription?.bind(client);
}

function accountControllerOptions(
  client: ResolvedAccountClient["client"],
  deletionConfig: ResolvedAccountClient["config"],
): ConstructorParameters<typeof AccountController>[0] {
  return {
    client,
    hostIdentities: client
      ? createAccountHostIdentityStorage(
          app.getPath("userData"),
          createAccountEncryption(safeStorage),
          { projectUrl: client.projectUrl },
        )
      : undefined,
    signInMethods: client
      ? createAccountSignInMethodStorage(
          app.getPath("userData"),
          createAccountEncryption(safeStorage),
          { projectUrl: client.projectUrl },
        )
      : undefined,
    billing: deletionConfig
      ? createBillingTransport(deletionConfig, (url) => shell.openExternal(url))
      : undefined,
    browserFlow: client
      ? createAccountBrowserFlow(client.projectUrl, (url) => shell.openExternal(url))
      : undefined,
    storage: client
      ? createAccountStorage(app.getPath("userData"), createAccountEncryption(safeStorage), {
          projectUrl: client.projectUrl,
        })
      : {
          read: async () => {
            throw new AccountStorageError();
          },
          write: async () => {
            throw new AccountStorageError();
          },
        },
  };
}

/** Called once after Electron readiness, using only the selected profile. */
export function registerAccountIpc(
  trusted: (sender: WebContents) => boolean,
  options: AccountIpcOptions = {},
) {
  const { client, config: deletionConfig } = resolveAccountClient();
  const controller = new AccountController(accountControllerOptions(client, deletionConfig));
  const isTrustedRequest = (raw: unknown) => {
    const event = raw as IpcMainInvokeEvent;
    return (
      event.sender.getType() === "window" &&
      event.senderFrame === event.sender.mainFrame &&
      trusted(event.sender)
    );
  };
  let deletionBindingBlock: string | null = null;
  let hostBinding: ReturnType<typeof createHostAccountBindingSync> | null = null;
  let directory: ReturnType<typeof createHostDirectorySync> | null = null;
  let directoryService: ReturnType<typeof createHostDirectoryTransport> | null = null;
  const bindingAuthorization = () => {
    const identity = controller.bindingAuthorization();
    return identity?.userId === deletionBindingBlock ? null : identity;
  };
  const localAccountRequest = (route: string, body?: unknown, signal?: AbortSignal) =>
    requestLocalOwner("account-access", route, body, signal);
  const deviceRemoval = createAccountDeviceRemovalWatch({
    localRequest: (route) => localAccountRequest(route),
    report: (code) => log.warn("[account-devices]", { code }),
  });
  // A removal an earlier run left unfinished is reported even while signed out.
  void deviceRemoval.check();
  // Main-only account bearer for the daemon's Amble AI lease. Refreshed before the
  // session lapses and cleared on sign-out; never sent to the renderer. The account
  // host UUID comes from the saved session, not the daemon's `srv_...` server id.
  // Owner routes can be reached before the managed daemon is listening (app launch, or
  // a daemon start/restart). Retry briefly instead of dropping the lease and waiting for
  // the minute-scale background cadence, which leaves a paid account without Amble AI.
  const deliverWithRetry = async (operation: () => Promise<unknown>): Promise<unknown> => {
    let lastError: unknown;
    for (const delay of [0, 500, 1_500, 3_000]) {
      if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
      try {
        return await operation();
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError;
  };
  const managedAi = createManagedAiAuthorizationSync({
    authorization: () => {
      const identity = bindingAuthorization();
      const host = controller.hostAuthorization();
      return identity && host ? { ...identity, hostId: host.hostId } : null;
    },
    localRequest: (route, body, signal) =>
      deliverWithRetry(() => requestLocalOwner("managed-ai", route, body, signal)),
  });
  if (deletionConfig) {
    try {
      hostBinding = createHostAccountBindingSync({
        authorization: bindingAuthorization,
        issueProof: createAccountHostProofIssuer(deletionConfig),
        localRequest: localAccountRequest,
        onBound: () => deviceRemoval.bound(),
        onRemovalFailed: () => void deviceRemoval.failed(),
        onSignedOut: () => void deviceRemoval.signedOut(),
        pendingSignOut: createPendingSignOutStore(app.getPath("userData")),
      });
      void hostBinding.resumeSignOut();
    } catch {
      /* Optional binding cannot prevent manual local use or account status. */
    }
  }
  // Account discovery is on by default; the operator kill switch can disable it.
  function mountDirectory() {
    if (!deletionConfig || !hostDirectoryEnabled()) return;
    try {
      directoryService = createHostDirectoryTransport(deletionConfig);
      if (hostBinding)
        directory = createHostDirectorySync({
          authorization: bindingAuthorization,
          service: directoryService,
          localRequest: localAccountRequest,
        });
    } catch {
      /* Optional directory failure cannot change local admission or account status. */
    }
  }
  mountDirectory();
  const directoryReader = createHostDirectoryReader({
    authorization: bindingAuthorization,
    service: directoryService,
    disabled: !hostDirectoryEnabled(),
  });
  ipcMain.handle(
    "lyre:account:directory",
    createHostDirectoryHandler(directoryReader, isTrustedRequest),
  );
  const handler = createAccountHandler(
    controller,
    isTrustedRequest,
    () => {
      // Capture the current lease and credential before sign-out retires them.
      void directory?.withdrawCurrent();
      void hostBinding?.signOut();
      void managedVoice?.retire();
      void managedAi.retire();
      return options.onSignOut?.();
    },
    options.onProviderSignedIn,
  );
  // Publication swallows every failure by design (it must never block local use), which
  // left "no computers" with nothing to diagnose. Log the codes, only when they change.
  let reportedDirectoryState = "";
  const reportDirectoryState = () => {
    const state = [
      hostBinding ? `binding=${hostBinding.lastError() ?? "ok"}` : "binding=not-mounted",
      directory ? `publish=${directory.lastError() ?? "ok"}` : "publish=not-mounted",
    ].join(" ");
    if (state === reportedDirectoryState) return;
    reportedDirectoryState = state;
    log.info(`[account-directory] ${state}`);
  };
  const syncHostDirectory = (force = false) => {
    void (hostBinding?.sync(force) ?? Promise.resolve())
      .catch(() => {})
      // A renewal can replace the binding before the old directory lease expires.
      .then(() => directory?.sync(true))
      .catch(() => {})
      .finally(() => {
        reportDirectoryState();
        background.reschedule();
      });
  };
  const safetyReporting = registerSafetyReportingIpc({
    trusted: isTrustedRequest,
    current: () => controller.deletionIdentity(),
    authorize: () => controller.deletionAuthorization(),
    config: deletionConfig,
  });
  let deletion: ReturnType<typeof createAccountDeletionController> | null = null;
  if (deletionConfig) {
    try {
      deletion = createAccountDeletionController({
        current: () => controller.deletionIdentity(),
        authorize: () => controller.deletionAuthorization(),
        clear: (identity) => {
          if (controller.isBindingAuthorizationCurrent(identity)) {
            void directory?.withdrawCurrent();
            void hostBinding?.signOut();
          }
          return controller.clearDeletedAccount(identity);
        },
        storage: createDeletionReceiptStorage(
          app.getPath("userData"),
          createAccountEncryption(safeStorage),
          { projectUrl: deletionConfig.projectUrl },
        ),
        send: createAccountDeletionTransport(deletionConfig),
      });
    } catch {
      /* Invalid public configuration or profile leaves deletion unavailable. */
    }
  }
  // Track whether the daemon has acknowledged the account's entitlement (a paid lease or
  // the signed-in Free state). Only an unacknowledged delivery is worth forcing.
  let entitlementDelivered = false;
  const previewEntitlement = createPreviewEntitlementSync({
    client,
    reconcileAppleSubscription: bindAppleSubscriptionReconciliation(client),
    authorization: () => controller.hostAuthorization(),
    deliver: async (lease) => {
      try {
        await deliverWithRetry(() =>
          requestLocalOwner("client-preview", "/entitlement", lease ?? {}),
        );
        entitlementDelivered = true;
      } catch {
        entitlementDelivered = false;
      }
    },
  });
  let managedVoice: ReturnType<typeof createManagedVoiceSync> | null = null;
  if (deletionConfig) {
    try {
      managedVoice = createManagedVoiceSync({
        ...createManagedVoiceTransport(deletionConfig),
        authorization: () => {
          const identity = bindingAuthorization();
          const host = controller.hostAuthorization();
          return identity && host && identity.accessToken === host.accessToken
            ? { ...identity, hostId: host.hostId }
            : null;
        },
        // Admission reuses a live lease; forcing a claim would duplicate the background
        // heartbeat the account refresh already runs.
        admit: () => previewEntitlement.sync(),
        localRequest: (route, body, signal) =>
          requestLocalOwner("managed-voice", route, body, signal),
      });
    } catch {
      /* Voice setup cannot prevent account or local text use. */
    }
  }
  ipcMain.handle("lyre:account:request", async (event, input) => {
    const result = await handler(event, input);
    // The Settings screen polls local status. Reading it must never renew a cloud lease.
    if (input.action !== "status") {
      syncHostDirectory(true);
      await previewEntitlement.sync(true);
      void managedVoice?.sync(true).finally(() => background.reschedule());
      void managedAi.sync(true).finally(() => background.reschedule());
      background.reschedule();
    }
    // Local only; the next five-second read shows what this one finds.
    if (input.action === "status") void deviceRemoval.check();
    const status = deviceRemoval.annotate(result);
    if (status.phase !== "connected" || !hostBinding?.awaitingSignOut()) return status;
    return Object.freeze({ ...status, awaitingSignOut: true });
  });
  const listSync = deletionConfig ? createAccountListSyncTransport(deletionConfig) : null;
  ipcMain.handle(
    "lyre:account:verificationRequired",
    createAccountVerificationHandler({
      trusted: isTrustedRequest,
      identity: async () => {
        await controller.deletionAuthorization();
        return controller.bindingAuthorization();
      },
      current: (identity) => controller.isBindingAuthorizationCurrent(identity),
      read: deletionConfig ? createAccountVerificationTransport(deletionConfig) : null,
    }),
  );
  ipcMain.handle(
    "lyre:account:usage",
    createAccountUsageHandler({
      trusted: isTrustedRequest,
      identity: async () => {
        await controller.deletionAuthorization();
        return controller.bindingAuthorization();
      },
      current: (identity) => controller.isBindingAuthorizationCurrent(identity),
      read: deletionConfig ? createAccountUsageTransport(deletionConfig) : null,
    }),
  );
  let cloudWorkspaces: ReturnType<typeof createCloudWorkspacesTransport> | null = null;
  try {
    const cloudControlOrigin = resolveCloudControlOrigin(process.env);
    if (cloudControlOrigin) {
      cloudWorkspaces = createCloudWorkspacesTransport({ endpoint: cloudControlOrigin });
    }
  } catch {
    // Invalid optional cloud configuration cannot affect account-free local use.
  }
  ipcMain.handle(
    "lyre:account:cloudWorkspaces",
    createAccountCloudWorkspacesHandler({
      trusted: isTrustedRequest,
      identity: async () => {
        await controller.deletionAuthorization();
        return controller.bindingAuthorization();
      },
      current: (identity) => controller.isBindingAuthorizationCurrent(identity),
      exchange: cloudWorkspaces,
      webAccessEnabled: async () => {
        const state = (await requestLocalOwner("web-access", "")) as { enabled?: unknown } | null;
        return state?.enabled === true;
      },
    }),
  );
  ipcMain.handle(
    "lyre:account:listSync",
    createAccountListSyncHandler({
      trusted: isTrustedRequest,
      identity: bindingAuthorization,
      current: (identity) => controller.isBindingAuthorizationCurrent(identity),
      exchange: listSync,
    }),
  );
  const passwordHandler = createAccountPasswordHandler(controller, isTrustedRequest);
  ipcMain.handle(
    "lyre:account:conversationShares",
    createConversationSharesHandler({
      trusted: isTrustedRequest,
      identity: bindingAuthorization,
      current: (identity) => controller.isBindingAuthorizationCurrent(identity),
      exchange: deletionConfig ? createConversationSharesTransport(deletionConfig).exchange : null,
    }),
  );
  ipcMain.handle(
    "lyre:account:teamsPeople",
    createPeopleHandler({
      trusted: isTrustedRequest,
      identity: bindingAuthorization,
      current: (identity) => controller.isBindingAuthorizationCurrent(identity),
      exchange: deletionConfig ? createPeopleTransport(deletionConfig) : null,
    }),
  );
  ipcMain.handle(
    "lyre:account:team-proof",
    createTeamProofHandler({
      trusted: isTrustedRequest,
      identity: bindingAuthorization,
      current: (identity) => controller.isBindingAuthorizationCurrent(identity),
      issue: deletionConfig ? createTeamProofIssuer(deletionConfig) : null,
    }),
  );
  ipcMain.handle(
    "lyre:account:organizations",
    createOrganizationHandler({
      trusted: isTrustedRequest,
      identity: bindingAuthorization,
      current: (identity) => controller.isBindingAuthorizationCurrent(identity),
      exchange: deletionConfig ? createOrganizationTransport(deletionConfig) : null,
    }),
  );
  ipcMain.handle("lyre:account:password", async (event, input) => {
    const result = await passwordHandler(event, input);
    // A password sign-in is an account transition like any other: re-check the
    // lease and managed services immediately instead of waiting for the poll.
    syncHostDirectory(true);
    await previewEntitlement.sync(true);
    void managedVoice?.sync(true).finally(() => background.reschedule());
    void managedAi.sync(true).finally(() => background.reschedule());
    background.reschedule();
    return result;
  });
  ipcMain.handle("lyre:account:deletion", async (event, input) => {
    if (!isTrustedRequest(event)) throw new Error("ACCOUNT_AUTH_REQUIRED");
    if (!deletion) throw new Error("ACCOUNT_DELETION_SETUP_REQUIRED");
    const requestIdentity = controller.deletionIdentity();
    try {
      const result = await deletion.request(input);
      if (["requested", "processing", "completed"].includes(result.phase)) {
        // Explicitly requested deletion retires this account's local ownership immediately.
        // Receipt-only status may refer to an older account, so it cannot block the current one.
        if (
          input.action === "request" &&
          requestIdentity &&
          controller.isBindingAuthorizationCurrent(requestIdentity)
        ) {
          void directory?.withdrawCurrent();
          deletionBindingBlock = requestIdentity.userId;
          void hostBinding?.signOut();
          void managedVoice?.retire();
          void managedAi.retire();
          directoryReader.status();
        }
        syncHostDirectory(true);
        await previewEntitlement.sync(true);
        background.reschedule();
      }
      return result;
    } catch (error) {
      publicDeletionFailure(error);
    }
  });
  const billingHandler = createAccountBillingHandler(controller, isTrustedRequest, (action) => {
    if (action !== "status") assertHostOperation(desktopHostDistribution(), "account-checkout");
  });
  ipcMain.handle("lyre:account:billing", async (event, input) => {
    const action = (input as { action?: unknown } | null)?.action;
    const result = await billingHandler(event, input);
    // A refusal otherwise leaves no trace: the renderer shows the copy and main
    // records nothing, so a support report cannot name the cause. Log only the
    // bounded outcome. No token, host id, email or request payload is included.
    if (result.code && typeof action === "string")
      log.warn("[account-billing] refused", { action, code: result.code, status: result.status });
    // A checkout, upgrade, cancellation or the Settings poll can change the paid
    // term. Re-read the host lease and the managed-AI bearer immediately so the
    // host enforces the new tier without waiting for the next background poll,
    // which is minutes away on Free. The account can also be charged on another
    // device, and the billing status reflects that before the host lease does.
    if (action !== "status" || result.tier) {
      void Promise.all([
        previewEntitlement.sync(true).catch(() => {}),
        managedAi.sync(true).catch(() => {}),
      ]).finally(() => background.reschedule());
    }
    return result;
  });
  const background = startAccountBackgroundRefresh({
    refresh: async () => {
      const phase = controller.status().phase;
      if (phase !== "signing-in" && phase !== "unconfigured") await controller.refresh();
      syncHostDirectory();
      await previewEntitlement.sync();
      await managedVoice?.sync();
      await managedAi.sync();
    },
    nextDelayMs: () =>
      Math.min(
        controller.nextRefreshDelayMs(),
        previewEntitlement.nextRefreshDelayMs(),
        managedVoice?.nextRefreshDelayMs() ?? Infinity,
        managedAi.nextRefreshDelayMs(),
        hostBinding?.nextRefreshDelayMs() ?? Infinity,
        directory?.nextRefreshDelayMs() ?? Infinity,
      ),
  });
  // As the app and its project load, make sure the saved account is restored and its
  // entitlement reached the daemon. This is the deterministic version of "activate Amble AI
  // on load", instead of waiting for the background cadence: a restore that failed or was
  // slow otherwise leaves the signed-out answer standing for five to ten minutes.
  // The account whose entitlement these checks have already confirmed with the daemon.
  let confirmedToken: string | null = null;
  const resync = async () => {
    const { phase } = controller.status();
    if (phase === "signing-in" || phase === "unconfigured") return;
    if (!controller.hostAuthorization()) await controller.refresh().catch(() => {});
    const token = controller.hostAuthorization()?.accessToken;
    if (!token || (entitlementDelivered && token === confirmedToken)) return;
    // Unforced, this still asks again when the account differs from the last answer, so an
    // acknowledged signed-out delivery does not count for the account restored after it.
    const unacknowledged = !entitlementDelivered;
    await previewEntitlement.sync(unacknowledged).catch(() => {});
    await managedAi.sync(unacknowledged).catch(() => {});
    confirmedToken = token;
    background.reschedule();
  };
  const startupTimers = [1_500, 4_000, 10_000, 20_000, 45_000, 90_000].map((delay) =>
    setTimeout(() => void resync(), delay),
  );
  for (const timer of startupTimers) timer.unref?.();
  app.once("before-quit", () => {
    directoryReader.close();
    void directory?.close();
    void hostBinding?.close();
    safetyReporting.close();
    deletion?.close();
    background.close();
    for (const timer of startupTimers) clearTimeout(timer);
    void previewEntitlement.close();
    void managedVoice?.close();
    void managedAi.close();
    void controller.dispose();
    ipcMain.removeHandler("lyre:account:request");
    ipcMain.removeHandler("lyre:account:password");
    ipcMain.removeHandler("lyre:account:deletion");
    ipcMain.removeHandler("lyre:account:billing");
    ipcMain.removeHandler("lyre:account:directory");
    ipcMain.removeHandler("lyre:account:listSync");
    ipcMain.removeHandler("lyre:account:usage");
    ipcMain.removeHandler("lyre:account:cloudWorkspaces");
    ipcMain.removeHandler("lyre:account:verificationRequired");
    ipcMain.removeHandler("lyre:account:teamsPeople");
    ipcMain.removeHandler("lyre:account:organizations");
    ipcMain.removeHandler("lyre:account:team-proof");
    ipcMain.removeHandler("lyre:account:conversationShares");
  });
  // Main-only bearer accessor for account-scoped owner admission. Remote-access
  // owns the enrollment transport; it must never receive a renderer-supplied token.
  return {
    accountAuthorization: () => controller.hostAuthorization(),
    authorizeHostAdmission: createAccountHostAdmission({
      authorization: bindingAuthorization,
      directory: directoryReader,
    }),
    resync,
  };
}

function publicDeletionFailure(error: unknown): never {
  const candidate =
    (error as { code?: unknown })?.code ?? (error instanceof Error ? error.message : null);
  const code =
    typeof candidate === "string" &&
    [
      "ACCOUNT_AUTH_REQUIRED",
      "ACCOUNT_STORAGE_UNAVAILABLE",
      "ACCOUNT_DELETION_SETUP_REQUIRED",
      "ACCOUNT_DELETION_REQUEST_INVALID",
      "ACCOUNT_DELETION_ALREADY_REQUESTED",
      "ACCOUNT_DELETION_RECEIPT_INVALID",
      "ACCOUNT_DELETION_BUSY",
      "ACCOUNT_DELETION_REVIEW_REQUIRED",
      "ACCOUNT_DELETION_RETRY_REQUIRED",
    ].includes(candidate)
      ? candidate
      : "ACCOUNT_DELETION_RETRY_REQUIRED";
  throw new Error(code);
}
