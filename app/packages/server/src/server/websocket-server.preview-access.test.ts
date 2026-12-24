import { expect, test } from "vitest";
import { VoiceAssistantWebSocketServer } from "./websocket-server.js";
import { DaemonPasswordStore } from "./auth/daemon-password-store.js";
import { createServerInfoConnectionStub } from "./test-utils/server-info-session.js";

// The Developer access level is not part of Amble, so its row (an Owner that is also a
// Developer session) is dropped; the share-grant row keeps its non-Owner coverage.
test.each([
  { mounted: false, owner: true, advertised: false },
  { mounted: true, owner: true, advertised: true },
  { mounted: true, owner: false, advertised: false },
  { mounted: true, owner: false, advertised: true, share: true },
])(
  "preview access management advertises only installed Owner RPCs: $mounted/$owner",
  ({ mounted, owner, advertised, ...grants }) => {
    const server = Object.create(VoiceAssistantWebSocketServer.prototype);
    server.daemonConfigStore = { get: () => ({}) };
    server.passwordStore = new DaemonPasswordStore();
    server.frameCodecs = [];
    server.sharedQueueStaging = { available: false, imagesAvailable: false };
    server.providerSnapshotManager = { supportsConfigRequiredProvider: () => false };
    server.previewAccessManagement = mounted ? {} : undefined;
    const info = server.buildServerInfoStatusPayload(
      createServerInfoConnectionStub({
        supports: () => true,
        getPermissions: () => (owner ? ["access.manage"] : []),
        allowsPermission: (permission: string) =>
          (owner && permission === "access.manage") ||
          ("share" in grants && permission === "app.share"),
        allowsAppAction: () => owner || "share" in grants,
      }),
    );
    expect(info.features.previewAccessManagement).toBe(advertised ? true : undefined);
  },
);
