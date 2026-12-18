import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocketServer } from "ws";
import { executeAutomationCommand } from "../browser-automation/service.js";
import { combineRegistries, RealTabRegistry } from "./tab-registry.js";

const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => new Promise((r) => s.close(() => r(null)))));
});

/** A tiny DevTools endpoint: PUT /json/new, GET /json/close/:id and a page websocket. */
async function fakeBrowser() {
  const calls: string[] = [];
  let url = "about:blank";
  const server = createServer((req, res) => {
    const base = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/devtools/page/T1`;
    if (req.method === "PUT" && req.url?.startsWith("/json/new")) {
      url = decodeURIComponent(req.url.split("?")[1] ?? "about:blank");
      res.end(JSON.stringify({ id: "T1", webSocketDebuggerUrl: base }));
    } else if (req.url?.startsWith("/json/close/")) {
      calls.push("close");
      res.end("Target is closing");
    } else {
      res.statusCode = 404;
      res.end();
    }
  });
  const wss = new WebSocketServer({ server });
  wss.on("connection", (socket) => {
    socket.on("message", (data) => {
      const { id, method, params } = JSON.parse(String(data));
      calls.push(method);
      let result: unknown = {};
      if (method === "Page.getNavigationHistory") {
        result = { currentIndex: 0, entries: [{ id: 1, url, title: "Fake page" }] };
      } else if (method === "Runtime.evaluate") {
        result = { result: { value: `eval:${String(params.expression).slice(0, 12)}` } };
      }
      socket.send(JSON.stringify({ id, result }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  servers.push(server);
  return { httpUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, calls };
}

describe("RealTabRegistry", () => {
  it("opens a tab, lists it for its workspace and serves automation commands", async () => {
    const browser = await fakeBrowser();
    const registry = new RealTabRegistry();
    const browserId = await registry.open({
      serverId: "srv1",
      workspaceId: "ws1",
      url: "https://example.com/",
      httpUrl: browser.httpUrl,
    });
    const scope = { serverId: "srv1", workspaceId: "ws1" };
    expect(registry.listRegisteredBrowserIdsForWorkspace(scope)).toEqual([browserId]);
    expect(
      registry.listRegisteredBrowserIdsForWorkspace({ serverId: "srv1", workspaceId: "other" }),
    ).toEqual([]);
    expect(
      registry.listRegisteredBrowserIdsForWorkspace({ serverId: "srv2", workspaceId: "ws1" }),
    ).toEqual([]);
    expect(registry.getWorkspaceActiveBrowserId(scope)).toBe(browserId);

    const payload = await executeAutomationCommand(
      {
        type: "browser.automation.execute.request",
        requestId: "r1",
        agentId: "a",
        cwd: "/",
        workspaceId: "ws1",
        command: { command: "list_tabs", args: {} },
      } as never,
      registry,
      { serverId: "srv1", uploadRoot: null },
    );
    expect(payload).toMatchObject({ ok: true });
    expect(JSON.stringify(payload)).toContain("https://example.com/");
    expect(registry.getTabContents(browserId)?.getTitle()).toBe("Fake page");

    await registry.close(browserId);
    expect(browser.calls).toContain("close");
    expect(registry.getTabContents(browserId)).toBeNull();
  });

  it("refuses a non-loopback DevTools endpoint", async () => {
    const { CdpConnection } = await import("./cdp-connection.js");
    await expect(CdpConnection.connect("ws://example.com/devtools/page/x")).rejects.toThrow(
      /loopback/,
    );
  });

  it("combines registries without losing either side", async () => {
    const browser = await fakeBrowser();
    const real = new RealTabRegistry();
    const id = await real.open({
      serverId: "srv1",
      workspaceId: "ws1",
      url: "https://a.test/",
      httpUrl: browser.httpUrl,
    });
    const other = new RealTabRegistry();
    const combined = combineRegistries(other, real);
    const scope = { serverId: "srv1", workspaceId: "ws1" };
    expect(combined.listRegisteredBrowserIdsForWorkspace(scope)).toEqual([id]);
    expect(combined.getWorkspaceActiveBrowserId(scope)).toBe(id);
    expect(combined.getTabContents(id)).not.toBeNull();
    await real.closeAll();
  });
});
