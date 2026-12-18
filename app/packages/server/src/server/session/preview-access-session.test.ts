import { expect, test, vi } from "vitest";
import { PreviewAccessSession } from "./preview-access-session.js";
import { SessionAuthorization } from "../authorization/index.js";
import type { PreviewAccessRequest } from "@getpaseo/protocol/preview-access";
import type { PreviewAccessManagement } from "../../features/mobile-viewer/client-preview/index.js";
import type { SessionOutboundMessage } from "../messages.js";

const requests: PreviewAccessRequest[] = [
  { type: "preview.access.state.request", requestId: "state" },
  {
    type: "preview.access.approve.request",
    requestId: "approve",
    workspaceId: "notes",
    scriptName: "web",
    label: "Phone",
  },
  { type: "preview.access.revoke.request", requestId: "revoke", deviceId: "phone" },
  { type: "preview.access.content.request", requestId: "content", workspaceId: "notes" },
];
const state = {
  remotePreview: true,
  targets: [],
  nativeTargets: [],
  devices: [],
  selections: [],
  streamSources: [],
};
const service: PreviewAccessManagement = {
  state: async () => state,
  approve: async () => ({
    code: "code",
    offer: {
      serverId: "host",
      daemonPublicKeyB64: "key",
      relayEndpoint: "relay.test",
      relayUseTls: true,
    },
  }),
  revoke: () => ({ ok: true }),
  content: async () => [],
};
test("all access requests and responses require access.manage; app-only remains denied", () => {
  for (const request of requests) {
    const response = {
      type: request.type.replace(".request", ".response"),
    } as SessionOutboundMessage;
    for (const authority of [
      new SessionAuthorization([]),
      new SessionAuthorization(["workspace.read", "workspace.write"]),
      new SessionAuthorization(["access.manage"], true),
    ]) {
      expect(authority.allowsInbound(request)).toBe(false);
      expect(authority.allowsOutbound(response)).toBe(false);
    }
    const owner = new SessionAuthorization(["access.manage"]);
    expect(owner.allowsInbound(request)).toBe(true);
    expect(owner.allowsOutbound(response)).toBe(true);
    owner.replacePermissions([]);
    expect(owner.allowsOutbound(response)).toBe(false);
  }
});
test.each(requests)("denies $type before dispatch", async (request) => {
  const operations = {
    state: vi.fn(service.state),
    approve: vi.fn(service.approve),
    revoke: vi.fn(service.revoke),
    content: vi.fn(service.content),
  };
  const emit = vi.fn();
  await new PreviewAccessSession({ service: operations, canManage: () => false, emit }).handle(
    request,
  );
  for (const operation of Object.values(operations)) expect(operation).not.toHaveBeenCalled();
  expect(emit).toHaveBeenCalledWith(
    expect.objectContaining({
      type: "rpc_error",
      payload: expect.objectContaining({
        code: "PREVIEW_ACCESS_DENIED",
        requestId: request.requestId,
      }),
    }),
  );
});
test("withholds a completed state response after authority withdrawal", async () => {
  let permitted = true;
  const emit = vi.fn();
  await new PreviewAccessSession({
    service: {
      ...service,
      state: async () => {
        permitted = false;
        return state;
      },
    },
    canManage: () => permitted,
    emit,
  }).handle(requests[0]!);
  expect(
    emit.mock.calls.every(
      ([message]) =>
        message.type === "rpc_error" && message.payload.code === "PREVIEW_ACCESS_DENIED",
    ),
  ).toBe(true);
});

test("disabling Share app denies invitation creation without removing revoke or read access", async () => {
  const operations = {
    state: vi.fn(service.state),
    approve: vi.fn(service.approve),
    revoke: vi.fn(service.revoke),
  };
  const emit = vi.fn();
  const session = new PreviewAccessSession({
    service: operations,
    canManage: () => true,
    canShare: () => false,
    emit,
  });
  for (const request of requests) await session.handle(request);
  expect(operations.approve).not.toHaveBeenCalled();
  expect(operations.state).toHaveBeenCalledOnce();
  expect(operations.revoke).toHaveBeenCalledOnce();
  expect(emit).toHaveBeenCalledWith(
    expect.objectContaining({
      type: "rpc_error",
      payload: expect.objectContaining({ code: "PREVIEW_ACCESS_DENIED" }),
    }),
  );
});

test("Share app permission cannot change device access or permissions", () => {
  const sharing = new SessionAuthorization(["app.share"]);
  expect(sharing.allowsInbound(requests[0]!)).toBe(true);
  expect(sharing.allowsInbound(requests[1]!)).toBe(true);
  expect(sharing.allowsInbound(requests[2]!)).toBe(false);
  expect(sharing.allowsPermission("access.manage")).toBe(false);
  expect(sharing.allowsPermission("daemon.manage")).toBe(false);
});

test("the feature boundary permits app sharing without device administration or desktop grants", async () => {
  const operations = {
    state: vi.fn(async () => ({
      ...state,
      devices: [
        {
          id: "private-device",
          label: "Owner's device",
          workspaceId: "notes",
          scriptName: "web",
          launchPolicy: "attach-only" as const,
          desktopAccess: true,
        },
      ],
      nativeTargets: [
        {
          projectId: "private-project",
          targetId: "native",
          title: "Private native app",
          workspaceId: "notes",
          scriptName: "native",
        },
      ],
      streamSources: [{ id: "private-screen" }],
    })),
    approve: vi.fn(service.approve),
    revoke: vi.fn(service.revoke),
  };
  const emit = vi.fn();
  const session = new PreviewAccessSession({
    service: operations,
    canManage: () => false,
    canShare: () => true,
    emit,
  });
  for (const request of requests) await session.handle(request);
  expect(operations.state).toHaveBeenCalledOnce();
  expect(operations.approve).toHaveBeenCalledOnce();
  expect(operations.revoke).not.toHaveBeenCalled();
  expect(emit).toHaveBeenCalledWith(
    expect.objectContaining({
      type: "preview.access.state.response",
      payload: expect.objectContaining({
        state: expect.objectContaining({
          devices: [],
          nativeTargets: [],
          streamSources: [],
        }),
      }),
    }),
  );
  await session.handle({
    ...requests[1]!,
    type: "preview.access.approve.request",
    workspaceId: "notes",
    scriptName: "web",
    label: "Viewer",
    streamScope: { sourceId: "screen", grant: "control" },
  });
  expect(operations.approve).toHaveBeenCalledOnce();
  expect(emit).toHaveBeenCalledWith(
    expect.objectContaining({
      type: "rpc_error",
      payload: expect.objectContaining({ code: "PREVIEW_ACCESS_DENIED" }),
    }),
  );
});
test("keeps the specific Web Access refusal code on an approval", async () => {
  const emit = vi.fn();
  const approve = vi.fn(async () => {
    throw new Error("WEB_ACCESS_UNAVAILABLE");
  });
  await new PreviewAccessSession({
    service: { ...service, approve },
    canManage: () => true,
    emit,
  }).handle({
    type: "preview.access.approve.request",
    requestId: "approve",
    workspaceId: "notes",
    scriptName: "web",
    label: "Viewer",
  });
  expect(emit).toHaveBeenCalledWith({
    type: "rpc_error",
    payload: {
      requestId: "approve",
      requestType: "preview.access.approve.request",
      code: "WEB_ACCESS_UNAVAILABLE",
      error: "Couldn't read or change app-only access. (WEB_ACCESS_UNAVAILABLE)",
    },
  });
});

test("missing service and private errors produce bounded unavailable diagnostics", async () => {
  for (const available of [
    undefined,
    {
      ...service,
      state: async () => {
        throw new Error("private-token private-path");
      },
    },
    {
      ...service,
      state: async () => {
        throw new Error("WEB_ACCESS_UNAVAILABLE");
      },
    },
  ]) {
    const emit = vi.fn();
    await new PreviewAccessSession({ service: available, canManage: () => true, emit }).handle(
      requests[0]!,
    );
    expect(emit).toHaveBeenCalledWith({
      type: "rpc_error",
      payload: {
        requestId: "state",
        requestType: "preview.access.state.request",
        code: "PREVIEW_ACCESS_UNAVAILABLE",
        error: "Couldn't read or change app-only access. (PREVIEW_ACCESS_UNAVAILABLE)",
      },
    });
  }
});
test("a single shared item is listed and shared by the owner only", async () => {
  const item = { ...requests[1]!, scriptName: "lyre-shared-item:video-editor:cut" };
  for (const request of [item, requests[3]!] as PreviewAccessRequest[]) {
    const approve = vi.fn(service.approve);
    const content = vi.fn(service.content);
    const emit = vi.fn();
    await new PreviewAccessSession({
      service: { ...service, approve, content },
      canManage: () => false,
      canShare: () => true,
      emit,
    }).handle(request);
    expect(approve).not.toHaveBeenCalled();
    expect(content).not.toHaveBeenCalled();
    expect(emit).toHaveBeenCalledWith(expect.objectContaining({ type: "rpc_error" }));
  }
});
