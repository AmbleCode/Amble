import { defineBrowserCommand } from "@vitest/browser-playwright";
import type { BrowserCommandContext } from "vitest/node";
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";

let fixture: { url: string; close(): Promise<void> } | undefined;

type ToolsClient = Awaited<
  ReturnType<
    typeof import("../../packages/server/src/server/test-utils/daemon-test-context.js").createDaemonTestContext
  >
>["client"];

/**
 * A configuration write still queued from daemon startup can commit after this save and replace
 * the list with the one it started from, so save until the tools are still listed afterwards.
 */
async function saveToolsUntilListed(
  client: ToolsClient,
  servers: Parameters<ToolsClient["setMcpRegistry"]>[0]["servers"] & object,
) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const saved = await client.setMcpRegistry({ servers });
    if (!saved.ok) throw new Error(`Fixture tools were refused: ${saved.errorCode}`);
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const listed = await client.listMcpRegistry();
    if (listed.servers.length === Object.keys(servers).length) return;
  }
  throw new Error("Fixture tools did not stay saved");
}

export const startMcpAppsFixture = defineBrowserCommand(
  async ({ page: browserPage }: BrowserCommandContext) => {
    if (fixture) throw new Error("Fixture already owned");
    const { createDaemonTestContext } =
      await import("../../packages/server/src/server/test-utils/daemon-test-context.js");
    const server = createServer(async (request, response) => {
      if (request.method !== "POST") {
        response.writeHead(405).end();
        return;
      }
      let body = "";
      for await (const chunk of request) body += chunk;
      const message = JSON.parse(body);
      if (message.id === undefined) {
        response.writeHead(202).end();
        return;
      }
      let result: unknown;
      if (message.method === "initialize")
        result = {
          protocolVersion: message.params.protocolVersion,
          capabilities: { tools: {}, resources: {} },
          serverInfo: { name: "fixture", version: "1" },
        };
      else if (message.method === "tools/list")
        result = {
          tools: [
            {
              name: "totals",
              inputSchema: { type: "object" },
              _meta: { ui: { resourceUri: "ui://fixture/totals" } },
            },
          ],
        };
      else
        result = {
          contents: [
            {
              uri: message.params.uri,
              mimeType: "text/html;profile=mcp-app",
              text: "<h2>Quarterly totals</h2><button onclick=\"this.textContent='Sorted totals'\">Sort totals</button>",
            },
          ],
        };
      response
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify({ jsonrpc: "2.0", id: message.id, result }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as { port: number };
    const closeServer = async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    };
    const ctx = await createDaemonTestContext({
      corsAllowedOrigins: [new URL(browserPage.url()).origin],
      pluginsEnabled: false,
      mcpEnabled: false,
      autoArchiveAfterMerge: false,
    }).catch(async (error) => {
      await closeServer();
      throw error;
    });
    await saveToolsUntilListed(ctx.client, {
      fixture: {
        type: "http",
        url: `http://127.0.0.1:${port}/mcp`,
        headers: { Authorization: "fixture-private-auth" },
      },
      local: { type: "stdio", command: "never-executed" },
    }).catch(async (error) => {
      await ctx.cleanup();
      await closeServer();
      throw error;
    });
    fixture = {
      url: `ws://127.0.0.1:${ctx.daemon.port}/ws`,
      close: async () => {
        await ctx.cleanup();
        await closeServer();
      },
    };
    return fixture.url;
  },
);
export const stopMcpAppsFixture = defineBrowserCommand(async () => {
  const active = fixture;
  fixture = undefined;
  await active?.close();
});
export const interactMcpApp = defineBrowserCommand(async ({ iframe }: BrowserCommandContext) => {
  const app = iframe
    .getByTitle("totals read-only UI")
    .contentFrame()
    .getByTitle("Untrusted tool UI")
    .contentFrame();
  await app.getByRole("button", { name: "Sort totals" }).click();
  return app.getByRole("button", { name: "Sorted totals" }).count();
});
export const inspectMcpApp = defineBrowserCommand(
  async ({ iframe }: BrowserCommandContext, title: string) => {
    return iframe
      .getByTitle(title)
      .contentFrame()
      .getByTitle("Untrusted tool UI")
      .contentFrame()
      .locator("body")
      .evaluate((body) => ({ ...body.dataset }));
  },
);
export const inspectMcpAppAppearance = defineBrowserCommand(
  async ({ iframe }: BrowserCommandContext, title: string) => {
    return iframe
      .getByTitle(title)
      .contentFrame()
      .getByTitle("Untrusted tool UI")
      .contentFrame()
      .locator("body")
      .evaluate((body) => ({
        color: getComputedStyle(body).color,
        scheme:
          body.ownerDocument.querySelector('meta[name="color-scheme"]')?.getAttribute("content") ??
          "unknown",
      }));
  },
);
export const runMcpNavigationAttack = defineBrowserCommand(
  async ({ iframe }: BrowserCommandContext) => {
    await iframe
      .getByTitle("attack read-only UI")
      .contentFrame()
      .getByTitle("Untrusted tool UI")
      .contentFrame()
      .locator("body")
      .evaluate(() => (window as unknown as { runAttack(): void }).runAttack());
  },
);
const probes = new WeakMap<
  object,
  {
    label: string;
    urls: string[];
    hash: string;
    handler: (route: import("playwright").Route) => Promise<void>;
  }
>();
export const startMcpNetworkProbe = defineBrowserCommand(
  async ({ page: browserPage }: BrowserCommandContext, label: string) => {
    if (probes.has(browserPage)) throw new Error("Probe already owned");
    const urls: string[] = [];
    const handler = async (route: import("playwright").Route) => {
      urls.push(route.request().url());
      await route.abort();
    };
    await browserPage.context().route("https://mcp-escape.invalid/**", handler);
    const hash = createHash("sha256")
      .update(readFileSync(path.resolve(process.cwd(), "src/features/mcp/mcp-apps/sandbox.ts")))
      .digest("hex");
    probes.set(browserPage, { label, urls, hash, handler });
  },
);
export const stopMcpNetworkProbe = defineBrowserCommand(
  async ({ page: browserPage }: BrowserCommandContext) => {
    const probe = probes.get(browserPage);
    if (!probe) throw new Error("Probe not owned");
    await browserPage.waitForTimeout(150);
    await browserPage.context().unroute("https://mcp-escape.invalid/**", probe.handler);
    probes.delete(browserPage);
    const outputFile = path.resolve(
      process.cwd(),
      `../../../output/docs-research-implementation-20261008/mcp-apps/navigation-probe-${probe.label.replace(/[^A-Za-z0-9_-]/g, "")}.json`,
    );
    mkdirSync(path.dirname(outputFile), { recursive: true });
    writeFileSync(
      outputFile,
      JSON.stringify(
        {
          case: probe.label,
          sandboxSha256: probe.hash,
          destinationRequests: probe.urls,
          frameUrls: browserPage.frames().map((frame) => frame.url()),
          interception: "Chromium context.route before network dispatch",
          observedAfterMs: 150,
        },
        null,
        2,
      ),
    );
    return probe.urls;
  },
);
declare module "vitest/browser" {
  interface BrowserCommands {
    startMcpAppsFixture(): ReturnType<typeof startMcpAppsFixture>;
    stopMcpAppsFixture(): ReturnType<typeof stopMcpAppsFixture>;
    interactMcpApp(): ReturnType<typeof interactMcpApp>;
    inspectMcpApp(title: string): ReturnType<typeof inspectMcpApp>;
    inspectMcpAppAppearance(title: string): ReturnType<typeof inspectMcpAppAppearance>;
    runMcpNavigationAttack(): ReturnType<typeof runMcpNavigationAttack>;
    startMcpNetworkProbe(label: string): ReturnType<typeof startMcpNetworkProbe>;
    stopMcpNetworkProbe(): ReturnType<typeof stopMcpNetworkProbe>;
  }
}
