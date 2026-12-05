const testEligibility = () =>
  ["codex", "opencode", "claude"].map((provider) => ({
    provider,
    allowed: true,
    reason: "Fake policy for grant and limit tests",
  }));
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { ModelLendingStore } from "./store.js";
import { ModelLendingDailyCounter } from "./daily-counter.js";
import { ModelLendingService } from "./service.js";
import { ModelLendingSession } from "./session.js";
import { ModelLendingHistory } from "./history.js";
import type { SessionOutboundMessage } from "../../../server/messages.js";
import { VoiceAssistantWebSocketServer } from "../../../server/websocket-server.js";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
test("activity records the resolved provider name for display", () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "amble-lending-provider-label-"));
  roots.push(root);
  const service = new ModelLendingService(
    new ModelLendingStore(root, [], false, testEligibility),
    new ModelLendingDailyCounter(root),
    () => [],
    undefined,
    undefined,
    (provider) => (provider === "opencode" ? "Full - Exampleaccount1" : undefined),
  );
  service.startRequest(
    {
      requestId: "source-request",
      principalId: "developer",
      principalLabel: "Dev laptop",
      provider: "opencode",
      model: "model",
    },
    () => {},
  );
  expect(service.activity().active[0]).toMatchObject({
    provider: "opencode",
    providerLabel: "Full - Exampleaccount1",
  });
});

test("owner lending RPC round trip, developer denial, and principal cleanup", async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "amble-lending-rpc-"));
  roots.push(root);
  const service = new ModelLendingService(
    new ModelLendingStore(root, [], false, testEligibility),
    new ModelLendingDailyCounter(root),
    () => [{ principalId: "developer", label: "Dev laptop" }],
  );
  const messages: SessionOutboundMessage[] = [];
  let manage = false;
  const session = new ModelLendingSession(
    service,
    () => manage,
    (message) => messages.push(message),
  );
  await session.dispatch({ type: "remote.models.lending.get.request", requestId: "denied" });
  expect(messages.at(-1)).toMatchObject({
    type: "rpc_error",
    payload: { code: "REMOTE_MODEL_DENIED" },
  });
  manage = true;
  await session.dispatch({
    type: "remote.models.lending.set.request",
    requestId: "set",
    grant: [{ provider: "codex", model: "o3" }],
    defaultLimits: { concurrent: 2 },
    limits: { developer: { perDay: 5 } },
  });
  expect(messages.at(-1)).toMatchObject({
    type: "remote.models.lending.set.response",
    payload: { grant: [{ provider: "codex", model: "o3" }] },
  });
  await session.dispatch({ type: "remote.models.lending.get.request", requestId: "get" });
  expect(messages.at(-1)).toMatchObject({
    type: "remote.models.lending.get.response",
    payload: {
      developers: [{ principalId: "developer", label: "Dev laptop" }],
      limits: { developer: { perDay: 5 } },
    },
  });
  await session.dispatch({
    type: "remote.models.lending.set.request",
    requestId: "unknown",
    grant: [],
    limits: { unknown: { concurrent: 1 } },
  });
  expect(messages.at(-1)).toMatchObject({
    type: "rpc_error",
    payload: { requestId: "unknown", code: "REMOTE_MODEL_DENIED" },
  });
  expect(service.get().grant).toEqual([{ provider: "codex", model: "o3" }]);
  service.removePrincipal("developer");
  expect(service.get().limits).toEqual({});
});

test("empty principal permissions remove saved lending limits", () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "amble-lending-revoke-"));
  roots.push(root);
  const service = new ModelLendingService(
    new ModelLendingStore(root, [], false, testEligibility),
    new ModelLendingDailyCounter(root),
    () => [{ principalId: "developer", label: "Dev laptop" }],
  );
  service.set({ grant: [], limits: { developer: { perDay: 7 } } });
  const fake = {
    modelLending: service,
    pushNotifications: { revokePrincipal: () => {} },
    networkTunnel: { revokePrincipal: () => {} },
    hostLinks: new Map(),
    sessions: new Map(),
    pendingConnections: new Map(),
    externalSessionsByKey: new Map(),
    broadcastCapabilitiesUpdate: () => {},
    connectedClientsNotifier: { notify: () => {} },
  };
  VoiceAssistantWebSocketServer.prototype.updatePrincipalPermissions.call(
    fake as never,
    "developer",
    [],
  );
  expect(service.get().limits).toEqual({});
});

test("activity and stop RPCs require owner and principal removal retains history", async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "amble-lending-activity-rpc-"));
  roots.push(root);
  const history = new ModelLendingHistory(root, () => {});
  const service = new ModelLendingService(
    new ModelLendingStore(root, [], false, testEligibility),
    new ModelLendingDailyCounter(root),
    () => [{ principalId: "developer", label: "Dev laptop" }],
    history,
  );
  const canceled: string[] = [];
  const finish = service.startRequest(
    {
      requestId: "source-request",
      principalId: "developer",
      principalLabel: "Dev laptop",
      provider: "opencode",
      model: "model",
    },
    () => canceled.push("developer"),
  );
  const messages: SessionOutboundMessage[] = [];
  let manage = false;
  const session = new ModelLendingSession(
    service,
    () => manage,
    (message) => messages.push(message),
  );
  await session.dispatch({ type: "remote.models.lending.activity.request", requestId: "denied" });
  await session.dispatch({
    type: "remote.models.lending.stop.request",
    requestId: "denied-stop",
    principalId: "developer",
  });
  expect(messages.map((message) => message.type)).toEqual(["rpc_error", "rpc_error"]);
  expect(canceled).toEqual([]);
  manage = true;
  await session.dispatch({ type: "remote.models.lending.activity.request", requestId: "activity" });
  expect(messages.at(-1)).toMatchObject({
    type: "remote.models.lending.activity.response",
    payload: { active: [{ requestId: "source-request", principalLabel: "Dev laptop" }] },
  });
  await session.dispatch({
    type: "remote.models.lending.stop.request",
    requestId: "stop",
    principalId: "developer",
  });
  expect(messages.at(-1)).toMatchObject({
    type: "remote.models.lending.stop.response",
    payload: { stopped: 1 },
  });
  expect(canceled).toEqual(["developer"]);
  finish("REMOTE_MODEL_CANCELED");
  await history.flush();
  service.removePrincipal("developer");
  expect(service.activity().active).toEqual([]);
  expect(service.activity().history).toMatchObject([
    { requestId: "source-request", principalLabel: "Dev laptop", outcome: "REMOTE_MODEL_CANCELED" },
  ]);
});

test("removing one Owner pairing cancels only its requests while activity groups Owners", () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "amble-lending-owner-revoke-"));
  roots.push(root);
  const service = new ModelLendingService(
    new ModelLendingStore(root, [], false, testEligibility),
    new ModelLendingDailyCounter(root),
    () => [],
  );
  const canceled: string[] = [];
  const finishes: Array<ReturnType<ModelLendingService["startRequest"]>> = [];
  for (const principalId of ["owner-a", "owner-b"])
    finishes.push(
      service.startRequest(
        {
          requestId: principalId,
          principalId: "owner",
          principalLabel: principalId,
          provider: "opencode",
          model: "model",
        },
        () => canceled.push(principalId),
        principalId,
      ),
    );
  expect(service.activity().active.map((entry) => entry.principalId)).toEqual(["owner", "owner"]);
  service.removePrincipal("owner-a");
  expect(canceled).toEqual(["owner-a"]);
  finishes[0]!("REMOTE_MODEL_CANCELED");
  expect(service.stop("owner")).toBe(1);
  expect(canceled).toEqual(["owner-a", "owner-b"]);
  finishes[1]!("REMOTE_MODEL_CANCELED");
});
