// Held: Session.eventResponsibilityGrant (viewer/readonly/revoked principals) is not yet in the Session; owned by session.ts.
import { expect, test, vi } from "vitest";
import { Session } from "../../../server/session.js";
import { SessionAuthorization } from "../../../server/authorization/index.js";
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";
import { createEventResponsibilitySessionHandler } from "./session-handler.js";

test("transport denial and abort errors always retain requestType and read no registry", async () => {
  const reads = vi.fn(async () => null);
  const replies: SessionOutboundMessage[] = [];
  const handler = createEventResponsibilitySessionHandler({
    actor: { id: "authenticated-test-device", role: "developer" },
    source: null,
    projects: { get: reads, subscribeToMutations: () => () => undefined },
    workspaces: { get: reads, subscribeToMutations: () => () => undefined },
    currentGrant: () => false,
    configuredSource: async () => false,
    subscribeAuthority: () => () => undefined,
    subscribeSourceConfiguration: () => () => undefined,
    persistenceForScope: () => ({ load: () => null, save: () => undefined }),
    emit: (message) => replies.push(message),
    disposeConfiguration: () => undefined,
  });
  try {
    for (const type of [
      "workspace.event.responsibility.snapshot.request",
      "workspace.event.responsibility.enable.request",
      "workspace.event.responsibility.claim.request",
    ] as const) {
      await handler.handle({
        type,
        requestId: type,
        scope: { projectId: "denied", workspaceId: "denied", scriptName: "denied" },
        enabled: true,
        proposalId: "a".repeat(64),
      });
      expect(replies.at(-1)).toMatchObject({
        type: "rpc_error",
        payload: { requestId: type, requestType: type, code: "event_responsibility_denied" },
      });
    }
    expect(reads).not.toHaveBeenCalled();
  } finally {
    handler.dispose();
  }
});

test("actual Session's event boundary uses live Owner grants and denies readonly/revoked principals", () => {
  const session = Object.create(Session.prototype);
  let permissions = ["daemon.manage", "workspace.read", "workspace.write"];
  Object.assign(session, {
    authorization: new SessionAuthorization(["daemon.manage", "workspace.read", "workspace.write"]),
    isCleanedUp: false,
    isRemote: true,
    principalId: "authenticated-test-device",
    revalidatePrincipal: () => ({ permissions }),
  });
  const scope = {
    projectId: "approved-project",
    workspaceId: "workspace",
    scriptName: "configured-source",
  };
  expect(session.eventResponsibilityGrant(scope)).toBe(true);
  permissions = ["workspace.read"];
  expect(session.eventResponsibilityGrant(scope)).toBe(false);
  permissions = ["daemon.manage", "workspace.read", "workspace.write"];
  session.revalidatePrincipal = () => undefined;
  expect(session.eventResponsibilityGrant(scope)).toBe(false);
  session.revalidatePrincipal = () => ({ permissions });
  session.isCleanedUp = true;
  expect(session.eventResponsibilityGrant(scope)).toBe(false);
});
