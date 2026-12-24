import { expect, test } from "vitest";
import { VoiceAssistantWebSocketServer } from "./websocket-server.js";
import { DaemonPasswordStore } from "./auth/daemon-password-store.js";
import { createServerInfoSessionStub } from "./test-utils/server-info-session.js";

test.each([
  { state: "open", available: true, imagesAvailable: true },
  { state: "review required", available: true, imagesAvailable: false },
  { state: "closed", available: false, imagesAvailable: false },
])(
  "chat capability and $state staging reflect their actual owners",
  ({ available, imagesAvailable }) => {
    const server = Object.create(VoiceAssistantWebSocketServer.prototype) as {
      daemonConfigStore: { get: () => unknown };
      passwordStore: DaemonPasswordStore;
      frameCodecs: readonly never[];
      sharedQueueStaging: { available: boolean; imagesAvailable: boolean };
      providerSnapshotManager: { supportsConfigRequiredProvider: (provider: string) => boolean };
      buildServerInfoStatusPayload(connection: unknown): {
        features: {
          ambleChatWorkspaces: boolean;
          sharedPendingQueueAttachments: boolean;
          sharedPendingQueueImages: boolean;
        };
      };
    };
    server.daemonConfigStore = {
      get: () => ({ displayName: "Authored host", features: { peerCoordination: false } }),
    };
    server.passwordStore = new DaemonPasswordStore();
    server.frameCodecs = [];
    server.sharedQueueStaging = { available, imagesAvailable };
    server.providerSnapshotManager = { supportsConfigRequiredProvider: () => false };
    // The Developer access level is not part of Amble, so only write access varies.
    for (const [write, allowed] of [
      [true, true],
      [false, false],
    ]) {
      const session = createServerInfoSessionStub({
        supports: () => true,
        getPermissions: () => (write ? ["workspace.write"] : []),
        allowsPermission: (permission: string) => permission === "workspace.write" && write,
      });
      const features = server.buildServerInfoStatusPayload({ session }).features;
      expect(features.ambleChatWorkspaces).toBe(allowed);
      expect(features.sharedPendingQueueAttachments).toBe(available);
      expect(features.sharedPendingQueueImages).toBe(imagesAvailable);
    }
  },
);
