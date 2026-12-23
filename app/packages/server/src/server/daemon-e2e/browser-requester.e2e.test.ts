import { mkdirSync, mkdtempSync } from "node:fs";
import path from "node:path";
import type { BrowserAutomationExecuteRequest } from "@getpaseo/protocol/browser-automation/rpc-schemas";
import { expect, test } from "vitest";
import { DaemonClient } from "../test-utils/daemon-client.js";
import { createTestAgentClients } from "../test-utils/fake-agent-client.js";
import { createTestPaseoDaemon } from "../test-utils/paseo-daemon.js";
import { removeTempDirSync } from "../../test-utils/temp-dir.js";

const BROWSER_ID = "11111111-1111-4111-8111-111111111111";

/** A desktop app that can open tabs, recording what the computer asks of it. */
async function connectDesktop(url: string) {
  const client = new DaemonClient({ url });
  await client.connect();
  const opened: BrowserAutomationExecuteRequest[] = [];
  const registration = client.registerBrowserHost({
    hostKind: "desktop app",
    supportedCommands: ["new_tab"],
  });
  registration.subscribe({
    snapshot: () => {},
    update: (message) => {
      if (message.type !== "browser.automation.execute.request") return;
      opened.push(message);
      void client.sendBrowserAutomationExecuteResponse({
        type: "browser.automation.execute.response",
        payload: {
          requestId: message.requestId,
          ok: true,
          result: {
            command: "new_tab",
            browserId: BROWSER_ID,
            workspaceId: message.workspaceId ?? "",
            url: "https://example.com",
          },
        },
      });
    },
  });
  await registration.ready;
  return { client, opened };
}

test("an agent opens the browser on the computer the person wrote from", async () => {
  const artifactRoot = path.resolve(".artifacts");
  mkdirSync(artifactRoot, { recursive: true });
  const cwd = mkdtempSync(path.join(artifactRoot, "browser-requester-"));
  let daemon: Awaited<ReturnType<typeof createTestPaseoDaemon>> | undefined;
  const clients: DaemonClient[] = [];
  try {
    daemon = await createTestPaseoDaemon({
      paseoHomeRoot: path.join(cwd, "home"),
      staticDir: path.join(cwd, "static"),
      pluginsEnabled: false,
      agentClients: createTestAgentClients(),
    });
    const url = `ws://127.0.0.1:${daemon.port}/ws`;
    const host = await connectDesktop(url);
    clients.push(host.client);
    const laptop = await connectDesktop(url);
    clients.push(laptop.client);

    const agent = await host.client.createAgent({ provider: "codex", cwd });
    const openTab = () =>
      daemon!.daemon.browserToolsBroker.execute({
        source: "agent-tool",
        agentId: agent.id,
        workspaceId: agent.workspaceId,
        command: { command: "new_tab", args: {} },
      });

    await laptop.client.sendMessage(agent.id, "open amble browser for me");
    await expect(openTab()).resolves.toMatchObject({ ok: true });
    expect([host.opened.length, laptop.opened.length]).toEqual([0, 1]);

    await host.client.waitForFinish(agent.id);
    await host.client.sendMessage(agent.id, "and here");
    await expect(openTab()).resolves.toMatchObject({ ok: true });
    expect([host.opened.length, laptop.opened.length]).toEqual([1, 1]);
  } finally {
    await Promise.all(clients.map((client) => client.close()));
    await daemon?.close();
    removeTempDirSync(cwd);
  }
});
