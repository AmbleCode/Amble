import { expect, test, vi } from "vitest";
import { ViewerAppSession } from "./viewer-app-session.js";
import { SessionAuthorization } from "../authorization/index.js";
import type { SessionInboundMessage, SessionOutboundMessage } from "../messages.js";
import {
  mayManageViewerApps,
  type ViewerAppControl,
} from "../../features/mobile-viewer/client-preview/index.js";
const request = {
  type: "preview.viewer-app.request",
  requestId: "choice",
  workspaceId: "notes",
  operation: "get",
} as const;
test("viewer selection requires workspace write in both directions and denies app-only desktop sessions", () => {
  const response = { type: "preview.viewer-app.response" } as SessionOutboundMessage;
  for (const permissions of [[], ["workspace.read"], ["desktop.use"]] as const) {
    const authorization = new SessionAuthorization(permissions);
    expect(authorization.allowsInbound(request as SessionInboundMessage)).toBe(false);
    expect(authorization.allowsOutbound(response)).toBe(false);
  }
  expect(new SessionAuthorization(["workspace.write"]).allowsInbound(request)).toBe(true);
  expect(new SessionAuthorization(["workspace.write"], true).allowsInbound(request)).toBe(false);
});
test("only a managing connection that is not a viewer's may choose the viewers' app", () => {
  const holding = (permissions: ConstructorParameters<typeof SessionAuthorization>[0]) =>
    new SessionAuthorization(permissions);
  for (const permission of ["daemon.manage", "access.manage"] as const) {
    expect(mayManageViewerApps(false, holding([permission]))).toBe(true);
    // A viewer's desktop connection is refused whatever it holds.
    expect(mayManageViewerApps(true, holding([permission]))).toBe(false);
  }
  const unmanaged = [
    [],
    ["app.share"],
    ["desktop.use"],
    ["workspace.read", "workspace.write"],
  ] as const;
  for (const permissions of unmanaged) {
    expect(mayManageViewerApps(false, holding(permissions))).toBe(false);
  }
});
test("denied and revoked sessions cannot dispatch or receive viewer choices", async () => {
  let permitted = false;
  const emit = vi.fn();
  const handle = vi.fn<ViewerAppControl["handle"]>(async (_input, authorized) => {
    permitted = false;
    await authorized();
    return { requestId: "choice", workspaceId: "notes", selected: null, targets: [] };
  });
  const session = new ViewerAppSession({
    service: { handle },
    canUse: async (workspaceId) => permitted && workspaceId === "notes",
    emit,
  });
  await session.handle(request);
  expect(handle).not.toHaveBeenCalled();
  permitted = true;
  await session.handle(request);
  expect(handle).toHaveBeenCalledOnce();
  expect(
    emit.mock.calls.every(
      ([message]) =>
        message.type === "rpc_error" && message.payload.code === "PREVIEW_ACCESS_DENIED",
    ),
  ).toBe(true);
});
