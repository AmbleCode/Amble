import { afterEach, expect, test, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  createNativeDevelopmentHost,
  assertDevelopmentAuthority,
  type NativeDevelopmentHostOptions,
} from "./host.js";
import type { SessionOutboundMessage } from "../../../server/messages.js";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});
async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-native-development-"));
  roots.push(root);
  const controller = new AbortController();
  let allowed = true;
  let revision = "selection-1";
  const peer = { serverId: "host", projectId: "project", workspaceId: "workspace" };
  const authority = {
    principalId: "actor",
    signal: controller.signal,
    current: () => !controller.signal.aborted,
    authorize: vi.fn(async () => allowed),
  };
  const options: NativeDevelopmentHostOptions = {
    serverId: "host",
    directory: path.join(root, "owned"),
    environment: {},
    platform: "linux",
    resolveWorkspace: vi.fn(async () => ({ ...peer, root, revision: "workspace-1" })),
    inspectTarget: vi.fn(async () => ({
      projectId: "project",
      workspaceId: "workspace",
      targetId: "android-app",
      platform: "android",
      kind: "android-gradle",
      projectPath: "android",
      targetSelectionRevision: revision,
    })),
    inspectInventory: vi.fn(async () => ({
      targets: [{ id: "android-app", platform: "android" }],
      requirements: [],
      setupRequired: false,
    })),
    verifyReceipt: vi.fn(async (input) => input.receipt),
    acquireMutation: vi.fn(async () => () => {}),
  };
  const host = createNativeDevelopmentHost(options);
  const emit = vi.fn<(message: SessionOutboundMessage) => void>();
  const createExporter = vi.fn(() => ({ inspect: vi.fn(), export: vi.fn() }));
  const session = host.createSession({
    authority: async () => (allowed ? authority : null),
    createExporter,
    emit,
  });
  const request = {
    type: "native.build.readiness.inspect.request" as const,
    requestId: "inspect-1",
    inspectionId: "11111111-1111-4111-8111-111111111111",
    workspaceId: "workspace",
    sourceReceipt: null,
    binding: {
      source: peer,
      target: peer,
      sourceDigest: null,
      intent: { kind: "simulator-preview" as const, nativeTargetId: "android-app" },
    },
  };
  return {
    session,
    options,
    authority,
    controller,
    emit,
    createExporter,
    request,
    deny: () => {
      allowed = false;
    },
    changeTarget: () => {
      revision = "selection-2";
    },
  };
}
test("readiness composes actual target selection without a native lease, export or source mutation", async () => {
  const f = await fixture();
  await f.session.dispatch(f.request);
  expect(f.emit).toHaveBeenCalledWith(
    expect.objectContaining({
      type: "native.build.readiness.inspect.response",
      payload: expect.objectContaining({
        workspaceId: "workspace",
        result: expect.objectContaining({ kind: "report", selectionRevision: "selection-1" }),
      }),
    }),
  );
  expect(f.options.inspectTarget).toHaveBeenCalled();
  expect(f.options.acquireMutation).not.toHaveBeenCalled();
  expect(f.createExporter).not.toHaveBeenCalled();
  await f.session.dispose();
});
test("denial precedes target inspection and no late report escapes target replacement", async () => {
  const denied = await fixture();
  denied.deny();
  await denied.session.dispatch(denied.request);
  expect(denied.options.inspectTarget).not.toHaveBeenCalled();
  await denied.session.dispose();
  const replaced = await fixture();
  vi.mocked(replaced.options.inspectInventory).mockImplementation(async () => {
    replaced.changeTarget();
    return {
      targets: [{ id: "android-app", platform: "android" }],
      requirements: [],
      setupRequired: false,
    };
  });
  await replaced.session.dispatch(replaced.request);
  expect(
    replaced.emit.mock.calls.some(
      ([message]) =>
        "payload" in message &&
        "result" in message.payload &&
        message.payload.result &&
        typeof message.payload.result === "object" &&
        "kind" in message.payload.result &&
        message.payload.result.kind === "report",
    ),
  ).toBe(false);
  await replaced.session.dispose();
});
test("authority rejects already cancelled work and cancellation during asynchronous admission", async () => {
  const f = await fixture();
  f.controller.abort();
  await expect(assertDevelopmentAuthority(f.authority)).rejects.toThrow("DENIED");
  expect(f.authority.authorize).not.toHaveBeenCalled();
  const second = await fixture();
  second.authority.authorize.mockImplementation(async () => {
    second.controller.abort();
    return true;
  });
  await expect(assertDevelopmentAuthority(second.authority)).rejects.toThrow("DENIED");
  await Promise.all([f.session.dispose(), second.session.dispose()]);
});
