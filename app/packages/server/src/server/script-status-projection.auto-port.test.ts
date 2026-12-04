import { expect, test } from "vitest";
import { WorkspaceScriptPayloadSchema } from "@getpaseo/protocol/messages";
import { buildWorkspaceScriptPayloads } from "./script-status-projection.js";
import { createServiceProxySubsystem } from "./service-proxy.js";
import { createTestLogger } from "../test-utils/test-logger.js";
import { WorkspaceScriptRuntimeStore } from "./workspace-script-runtime-store.js";

test("a socket/pipe host without a public proxy projects a stopped auto-port service", () => {
  // Bootstrap supplies daemonPort=null for both Unix sockets and Windows pipes,
  // and publicBaseUrl=null when no public service proxy is configured.
  const scripts = buildWorkspaceScriptPayloads({
    workspaceId: "auto-port",
    workspaceDirectory: "unused-contract-directory",
    paseoConfig: {
      scripts: {
        preview: { type: "service", command: "node preview.cjs" },
        background: { command: "node worker.cjs" },
      },
    },
    // Construct the real typed subsystem; no standalone listener is started.
    serviceProxy: createServiceProxySubsystem({
      logger: createTestLogger(),
      publicBaseUrl: null,
    }),
    runtimeStore: new WorkspaceScriptRuntimeStore(),
    daemonPort: null,
    serviceProxyPublicBaseUrl: null,
    gitMetadata: { projectSlug: "auto-port", currentBranch: null },
  });
  const preview = scripts.find((script) => script.scriptName === "preview");
  expect(preview).toEqual({
    scriptName: "preview",
    type: "service",
    hostname: "preview--auto-port.localhost",
    port: null,
    localProxyUrl: null,
    publicProxyUrl: null,
    proxyUrl: null,
    tunnel: null,
    lifecycle: "stopped",
    health: null,
    exitCode: null,
    terminalId: null,
  });
  expect(WorkspaceScriptPayloadSchema.safeParse(preview).success).toBe(true);
  expect(scripts.find((script) => script.scriptName === "background")).toMatchObject({
    type: "script",
    port: null,
    proxyUrl: null,
    lifecycle: "stopped",
  });
});
