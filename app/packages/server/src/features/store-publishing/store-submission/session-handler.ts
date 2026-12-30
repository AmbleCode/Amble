import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type { StoreSubmissionSession } from "../../../server/store-submission/session.js";
import { expandTilde } from "../../../utils/path.js";
import { StoreSubmissionError } from "./errors.js";
import { allowsPublishCwd } from "./publish-cwd.js";

/** What the publish request path needs from its Session. */
export interface PublishSessionContext {
  /** Registered project roots and workspace cwds a publish `cwd` must sit inside. */
  publishRoots(): Promise<string[]>;
  /** Live remote-access policy for the publish action (Session.allowsAppAction("publish")). */
  allowsPublish(): boolean;
  storeSubmissionSession(): StoreSubmissionSession;
  emit(message: SessionOutboundMessage): void;
}

/**
 * Publish requests run project code (fastlane, expo prebuild, npm scripts). The
 * client-supplied `cwd` must be inside a registered project or workspace, so a client
 * cannot point publishing at an arbitrary directory (P43-SEC-02).
 */
export async function runPublishRequest(
  ctx: PublishSessionContext,
  msg: SessionInboundMessage,
): Promise<void> {
  const requestCwd =
    "cwd" in msg && typeof (msg as { cwd?: unknown }).cwd === "string"
      ? (msg as { cwd: string }).cwd
      : null;
  if (requestCwd !== null && !allowsPublishCwd(expandTilde(requestCwd), await ctx.publishRoots())) {
    ctx.emit({
      type: "rpc_error",
      payload: {
        requestId: (msg as { requestId: string }).requestId,
        requestType: msg.type,
        error:
          "This folder is not a project in this workspace. Add the project first, then publish.",
        code: "publish_folder_not_registered",
      },
    });
    return;
  }
  // Registry reads await; recheck current policy before any host publishing work.
  if (!ctx.allowsPublish()) {
    ctx.emit({
      type: "rpc_error",
      payload: {
        requestId: (msg as { requestId: string }).requestId,
        requestType: msg.type,
        code: "access_denied",
        error: "This connection cannot publish on this computer.",
      },
    });
    return;
  }
  await ctx.storeSubmissionSession().runAuthorized(
    async () => {
      if (!ctx.allowsPublish())
        throw new StoreSubmissionError(
          "access_denied",
          "This connection cannot publish on this computer.",
        );
    },
    () =>
      msg.type.startsWith("publish.web.")
        ? runWebPublishRequest(ctx, msg)
        : runStorePublishRequest(ctx, msg),
  );
}

/** Store, script, desktop and scaffold publish requests. */
async function runStorePublishRequest(
  ctx: PublishSessionContext,
  msg: SessionInboundMessage,
): Promise<void> {
  const session = ctx.storeSubmissionSession();
  switch (msg.type) {
    case "publish.store.inspect.request":
      await session.handleInspectRequest(msg);
      return;
    case "publish.store.install.request":
      await session.handleInstallRequest(msg);
      return;
    case "publish.store.credential.request":
      await session.handleCredentialRequest(msg);
      return;
    case "publish.store.identity.request":
      await session.handleIdentityRequest(msg);
      return;
    case "publish.store.release.request":
      await session.handleReleaseRequest(msg);
      return;
    case "publish.store.action.request":
      await session.handleActionRequest(msg);
      return;
    case "publish.store.actions.list.request":
      await session.handleActionsListRequest(msg);
      return;
    case "publish.store.project_code.consent.request":
      await session.handleProjectCodeConsentRequest(msg);
      return;
    case "publish.store.signing_credential.request":
      await session.handleSigningCredentialRequest(msg);
      return;
    case "publish.script.list.request":
      await session.handleScriptListRequest(msg);
      return;
    case "publish.script.run.request":
      await session.handleScriptRunRequest(msg);
      return;
    case "publish.script.save.request":
    case "publish.script.delete.request":
    case "publish.script.version_step.request":
      await session.handleScriptChangeRequest(msg);
      return;
    case "publish.desktop.inspect.request":
      await session.handleDesktopInspectRequest(msg);
      return;
    case "publish.desktop.run.request":
      await session.handleDesktopRunRequest(msg);
      return;
    case "publish.scaffold.inspect.request":
      await session.handleScaffoldInspectRequest(msg);
      return;
    case "publish.scaffold.write.request":
      await session.handleScaffoldWriteRequest(msg);
      return;
    default:
      return;
  }
}

/** Web hosting publish requests. */
async function runWebPublishRequest(
  ctx: PublishSessionContext,
  msg: SessionInboundMessage,
): Promise<void> {
  const session = ctx.storeSubmissionSession();
  switch (msg.type) {
    case "publish.web.inspect.request":
      await session.handleWebInspectRequest(msg);
      return;
    case "publish.web.token.request":
      await session.handleWebTokenRequest(msg);
      return;
    case "publish.web.install.request":
      await session.handleWebInstallRequest(msg);
      return;
    case "publish.web.run.request":
      await session.handleWebRunRequest(msg);
      return;
    case "publish.web.setup.request":
      await session.handleWebSetupRequest(msg);
      return;
    case "publish.web.phone.request":
      await session.handlePhoneAppRequest(msg);
      return;
    default:
      return;
  }
}
