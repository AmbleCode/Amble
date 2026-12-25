import { expect, test } from "vitest";
import type { EnvironmentConnectTarget } from "@amble/protocol/workspace-environments";
import type { HostProfile } from "@/types/host-connection";
import { environmentSshTargetUri, findEnvironmentSavedHost } from "./connection";

const target: EnvironmentConnectTarget = {
  scope: { projectId: "p", workspaceId: "w" },
  runtimeId: "runtime",
  runtimeRevision: 1,
  connection: { type: "amble", connectionId: "socket:/tmp/amble.sock", projectRoot: "/workspace" },
};
const host = (serverId: string): HostProfile => ({
  serverId,
  label: serverId,
  hostname: null,
  lifecycle: {},
  appearance: { color: "none", icon: "monitor", badgeDisplay: "icon" },
  connections: [{ id: "socket:/tmp/amble.sock", type: "directSocket", path: "/tmp/amble.sock" }],
  preferredConnectionId: null,
  createdAt: "",
  updatedAt: "",
});

test("resolves only an exact unambiguous saved client connection, including real socket IDs", () => {
  const saved = host("computer-a");
  expect(findEnvironmentSavedHost(target, [saved])).toBe(saved);
  expect(findEnvironmentSavedHost(target, [])).toBeNull();
  expect(findEnvironmentSavedHost(target, [saved, host("computer-b")])).toBeNull();
});

test("creates a validated SSH prefill without connecting or including any authentication values", () => {
  const ssh = {
    ...target,
    connection: {
      type: "ssh" as const,
      host: "dev.example.test",
      username: "developer",
      port: 2222,
      projectRoot: "/workspace",
    },
  };
  expect(environmentSshTargetUri(ssh)).toBe("ssh://developer@dev.example.test:2222");
  expect(() => environmentSshTargetUri(target)).toThrow("ENVIRONMENT_CONNECTION_FAILED");
});
