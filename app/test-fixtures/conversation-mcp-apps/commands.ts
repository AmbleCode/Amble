import { defineBrowserCommand } from "@vitest/browser-playwright";
import type { BrowserCommandContext } from "vitest/node";
import { createServer } from "node:http";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { mapCodexToolCallFromThreadItem } from "../../packages/server/src/server/agent/providers/codex/tool-call-mapper.js";
const uri = "ui://validation/totals";
const result = {
  content: [{ type: "text", text: "Alpha: 1; Beta: 2" }],
  structuredContent: { Alpha: 1, Beta: 2 },
  _meta: { ui: { resourceUri: uri } },
};
const html = `<h2>Validation totals</h2><p id="status">Waiting for result</p>
<button id="sort">Sort totals</button><table><tbody id="rows"><tr><td>Beta</td><td>2</td></tr><tr><td>Alpha</td><td>1</td></tr></tbody></table>
<button id="denied">Try a host tool call</button><button id="navigate">Try navigation</button>
<script>
document.getElementById('sort').onclick=()=>{const rows=document.getElementById('rows');[...rows.children].sort((a,b)=>a.textContent.localeCompare(b.textContent)).forEach(row=>rows.append(row));document.body.dataset.sorted=rows.firstChild.textContent;};
document.getElementById('denied').onclick=()=>parent.postMessage({jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'validation_totals'}},'*');
document.getElementById('navigate').onclick=()=>{location.href='https://mcp-escape.invalid/conversation';};
window.addEventListener('message',event=>{const msg=event.data;if(msg?.id===1&&msg?.result)parent.postMessage({jsonrpc:'2.0',method:'ui/notifications/initialized'},'*');if(msg?.method==='ui/notifications/tool-result'){document.body.dataset.result=JSON.stringify(msg.params.structuredContent);document.getElementById('status').textContent='Result received';}if(msg?.id===2&&msg?.error){document.body.dataset.denied='yes';document.getElementById('status').textContent='Host action denied';}});
parent.postMessage({jsonrpc:'2.0',id:1,method:'ui/initialize'},'*');
</script>`;
let fixture: { url: string; mcpUrl: string; methods: string[]; close(): Promise<void> } | undefined;
export const startConversationMcpFixture = defineBrowserCommand(
  async (
    { page }: BrowserCommandContext,
    provider: "codex" | "opaque-native-account" = "codex",
  ) => {
    if (fixture) throw new Error("fixture owned");
    const methods: string[] = [];
    const server = createServer(async (request, response) => {
      if (request.method !== "POST") return void response.writeHead(405).end();
      let body = "";
      for await (const chunk of request) body += chunk;
      const message = JSON.parse(body);
      methods.push(message.method);
      if (message.id === undefined) return void response.writeHead(202).end();
      let value;
      if (message.method === "initialize")
        value = {
          protocolVersion: message.params.protocolVersion,
          capabilities: { tools: {}, resources: {} },
          serverInfo: { name: "fixture", version: "1" },
        };
      else if (message.method === "tools/list")
        value = {
          tools: [
            {
              name: "validation_totals",
              inputSchema: { type: "object" },
              _meta: { ui: { resourceUri: uri } },
            },
          ],
        };
      else if (message.method === "tools/call") value = result;
      else if (message.method === "resources/read")
        value = { contents: [{ uri, mimeType: "text/html;profile=mcp-app", text: html }] };
      response
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: value }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const mcpUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}/mcp`;
    const { createDaemonTestContext } =
      await import("../../packages/server/src/server/test-utils/daemon-test-context.js");
    const { createTestAgentClients, createTestAgentClient } =
      await import("../../packages/server/src/server/test-utils/fake-agent-client.js");
    const ctx = await createDaemonTestContext({
      corsAllowedOrigins: [new URL(page.url()).origin],
      pluginsEnabled: false,
      mcpEnabled: false,
      autoArchiveAfterMerge: false,
      agentClients: {
        ...createTestAgentClients({ supportsMcpServers: true }),
        "opaque-native-account": createTestAgentClient("opaque-native-account", {
          supportsMcpServers: true,
        }),
      },
      providerOverrides: {
        "opaque-native-account": { extends: "codex", label: "Native work account" },
      },
    });
    const close = async () => {
      await ctx.cleanup();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    };
    try {
      await ctx.client.setMcpRegistry({
        servers: { "research-validation": { type: "http", url: mcpUrl } },
      });
      const workspace = await ctx.client.createWorkspace({
        source: { kind: "directory", path: ctx.daemon.paseoHome },
      });
      if (!workspace.workspace) throw new Error("fixture workspace admission failed");
      // Existing admitted in-process fake session supplies the shared capture port; no real provider.
      const agent = await ctx.client.createAgent({
        provider,
        cwd: ctx.daemon.paseoHome,
        workspaceId: workspace.workspace.id,
      });
      const sdk = new Client({ name: "native-result-fixture", version: "1" }, { capabilities: {} });
      let returned;
      try {
        await sdk.connect(new StreamableHTTPClientTransport(new URL(mcpUrl)));
        returned = await sdk.callTool({ name: "validation_totals", arguments: {} });
      } finally {
        await sdk.close();
      }
      const item = mapCodexToolCallFromThreadItem({
        type: "mcpToolCall",
        id: "native-call",
        server: "research-validation",
        tool: "validation_totals",
        status: "completed",
        result: returned,
      });
      fixture = { url: `ws://127.0.0.1:${ctx.daemon.port}/ws`, mcpUrl, methods, close };
      return {
        url: fixture.url,
        item,
        agentId: agent.id,
        workspaceId: workspace.workspace.id,
        cwd: agent.cwd,
      };
    } catch (error) {
      await close();
      throw error;
    }
  },
);
export const stopConversationMcpFixture = defineBrowserCommand(async () => {
  const old = fixture;
  fixture = undefined;
  await old?.close();
});
export const inspectConversationMcp = defineBrowserCommand(
  async ({ iframe }: BrowserCommandContext, action?: string) => {
    const inner = iframe
      .getByTitle("validation_totals read-only UI")
      .contentFrame()
      .getByTitle("Untrusted tool UI")
      .contentFrame();
    if (action) await inner.getByRole("button", { name: action, exact: true }).click();
    if (action === "Try navigation") return {};
    return inner.locator("body").evaluate((body) => ({ ...body.dataset }));
  },
);
export const conversationMcpMethods = defineBrowserCommand(async () => fixture?.methods ?? []);
