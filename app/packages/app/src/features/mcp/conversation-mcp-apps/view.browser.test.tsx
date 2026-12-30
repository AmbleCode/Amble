import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { beforeEach, expect, test, vi } from "vitest";
import { commands, page } from "vitest/browser";
import { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { hydrateStreamState, isAgentToolCallItem, type AgentToolCallData } from "@/types/stream";
import { ToolCallDetailsContent } from "@/components/tool-call-details";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { PanelVisibilityProvider } from "@/components/settings/panel-visibility";
import type { Theme } from "@/styles/theme";
import { ConversationMcpToolRow } from "./index";
import type { ToolDiagnosticReview } from "@getpaseo/protocol/tool-connection-diagnostics";
const fixture = vi.hoisted(() => ({
  client: null as unknown,
  connected: true,
  allowed: true,
  owner: true,
  supported: true,
  agentId: "agent",
  workspaceId: "workspace",
  cwd: "root",
  status: "idle",
  provider: "codex",
  mode: "light" as "light" | "dark",
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeIsConnected: () => fixture.connected,
}));
vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        host: {
          agents: new Map([
            [
              fixture.agentId,
              {
                id: fixture.agentId,
                provider: fixture.provider,
                status: fixture.status,
                workspaceId: fixture.workspaceId,
                cwd: fixture.cwd,
              },
            ],
          ]),
          serverInfo: {
            permissions: fixture.allowed ? ["daemon.manage"] : [],
            features: {
              ownerAccountTransfer: fixture.owner,
              mcpAppsReadOnly: fixture.supported,
              toolConnectionDiagnostics: fixture.supported,
            },
          },
        },
      },
    }),
}));

beforeEach(() => {
  fixture.provider = "codex";
});
vi.mock("@getpaseo/highlight", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  darkHighlightColors: {},
  lightHighlightColors: {},
  highlightCode: () => [],
  isLanguageSupported: () => false,
}));
vi.mock("react-i18next", async () => {
  const { en } = await import("@/features/navigation/i18n-overlay/locales/en");
  return {
    initReactI18next: { type: "3rdParty", init: () => undefined },
    useTranslation: () => ({
      t: (key: string) => {
        let value: unknown = en;
        for (const part of key.split(".")) value = (value as Record<string, unknown>)?.[part];
        return typeof value === "string" ? value : key;
      },
    }),
  };
});
vi.mock("react-native-unistyles", async () => {
  const { lightTheme, darkTheme } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    StyleSheet: {
      create: (styles: Styles | ((theme: Theme) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_, key: string) =>
              (typeof styles === "function" ? styles(current()) : styles)[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});

test.each([
  [390, "light"],
  [1280, "dark"],
] as const)(
  "completed native timeline → actual host/SDK → conversation table at %spx %s; result notification and navigation denial",
  async (width, mode) => {
    fixture.mode = mode;
    fixture.allowed = true;
    fixture.owner = true;
    fixture.supported = true;
    fixture.connected = true;
    await page.viewport(width, 850);
    const { lightTheme, darkTheme } = await import("@/styles/theme");
    document.body.style.background = (mode === "dark" ? darkTheme : lightTheme).colors.background;
    fixture.provider = "opaque-native-account";
    const started = await commands.startConversationMcpFixture("opaque-native-account");
    fixture.agentId = started.agentId;
    fixture.workspaceId = started.workspaceId;
    fixture.cwd = started.cwd;
    fixture.status = "idle";
    if (!started.item) throw new Error("missing native fixture");
    const stream = hydrateStreamState([
      {
        event: { type: "timeline", provider: fixture.provider, item: started.item },
        timestamp: new Date(),
      },
    ]);
    const item = stream[0];
    if (!item || !isAgentToolCallItem(item)) throw new Error("missing actual timeline row");
    const data = item.payload.data;
    const client = new DaemonClient({ url: started.url, clientId: "conversation-browser" });
    fixture.client = client;
    const host = document.createElement("div");
    host.style.background = (mode === "dark" ? darkTheme : lightTheme).colors.background;
    host.style.minHeight = "850px";
    document.body.append(host);
    const root = createRegistriesRoot(host);
    const render = async (active = true, scope = fixture.workspaceId, shown = true) =>
      act(async () =>
        root.render(
          <RetainedPanelActivity active={active}>
            <PanelVisibilityProvider visible={shown}>
              <input aria-label="Existing unsent draft" defaultValue="KEEP THIS DRAFT" />
              <ConversationMcpToolRow
                serverId="host"
                agentId={fixture.agentId}
                workspaceId={scope}
                workspaceRoot={fixture.cwd}
                data={data}
              >
                <ToolCallDetailsContent toolName={data.name} detail={data.detail} />
              </ConversationMcpToolRow>
            </PanelVisibilityProvider>
          </RetainedPanelActivity>,
        ),
      );
    try {
      await client.connect();
      expect(client.getLastServerInfoMessage()?.features?.mcpAppsReadOnly).toBe(true);
      expect(client.getLastServerInfoMessage()?.features?.ownerAccountTransfer).toBe(true);
      const launch = await client.reviewToolConnection("research-validation", fixture.agentId);
      expect(launch.launch).toMatchObject({
        status: "matches",
        provider: fixture.provider,
        nativeMcpAdapter: "codex",
        authentication: "not-established-by-sdk-probe",
      });
      await render();
      expect(host.querySelector("iframe")).toBeNull();
      expect(host.textContent).toContain("Alpha");
      await page.getByRole("button", { name: "Open interactive tool UI", exact: true }).click();
      await expect
        .poll(async () => (await commands.inspectConversationMcp()).result)
        .toBe('{"Alpha":1,"Beta":2}');
      expect((await commands.inspectConversationMcp("Sort totals")).sorted).toBe("Alpha1");
      await commands.inspectConversationMcp("Try a host tool call");
      await expect.poll(async () => (await commands.inspectConversationMcp()).denied).toBe("yes");
      await expect.poll(() => host.textContent).toContain("MCP_APPS_READ_ONLY");
      expect(
        (await commands.conversationMcpMethods()).filter((method) => method === "tools/call"),
      ).toHaveLength(1);
      expect(host.textContent).toContain(
        "Initialized from this completed conversation tool result",
      );
      await page.screenshot({
        path: `../../../../../../../output/parity-interactive-tools-20261022/conversation-${width}-${mode}.png`,
      });
      await commands.startMcpNetworkProbe(`conversation-${width}`);
      await commands.inspectConversationMcp("Try navigation");
      expect(await commands.stopMcpNetworkProbe()).toEqual([]);
      await page.getByRole("button", { name: "Close interactive tool UI", exact: true }).click();
      await page.getByRole("button", { name: "Open interactive tool UI", exact: true }).click();
      await expect.poll(() => host.querySelector("iframe")).not.toBeNull();
      const registry = await client.listMcpRegistry();
      const server = registry.servers.find((value) => value.name === "research-validation");
      expect(server).toBeTruthy();
      // A real credential-bearing configuration write invalidates the active resource.
      await client.setMcpRegistry({
        servers: {
          "research-validation": {
            type: "http",
            url: server!.url!,
            headers: { Authorization: "validation-only" },
          },
        },
      });
      await expect.poll(() => host.querySelector("iframe")).toBeNull();
      expect(
        (await client.reviewToolConnection("research-validation", fixture.agentId)).launch?.status,
      ).toBe("different");
      expect(await client.listMcpApps("research-validation")).toHaveLength(1);
      // A selected provider is verified when the result is discovered, so a launch that no longer
      // matches the saved settings offers guidance instead of a button.
      await expect.poll(() => host.textContent).toContain("Interactive tool UI unavailable");
      expect(host.textContent).not.toContain("Open interactive tool UI");
      expect(host.querySelector("iframe")).toBeNull();
      await render(false);
      expect(host.querySelector("iframe")).toBeNull();
      await render(true, "another-workspace");
      expect(host.querySelector("iframe")).toBeNull();
      fixture.connected = false;
      await render();
      expect(host.textContent).toContain("text details remain available");
      expect((host.querySelector("input") as HTMLInputElement).value).toBe("KEEP THIS DRAFT");
      fixture.connected = true;
      fixture.allowed = false;
      await render();
      expect(host.querySelector("iframe")).toBeNull();
      expect(host.textContent).toContain("Alpha");
      fixture.allowed = true;
      fixture.owner = false;
      await render();
      expect(host.querySelector("iframe")).toBeNull();
      expect(host.textContent).toContain("text details remain available");
      fixture.owner = true;
      fixture.supported = false;
      await render();
      expect(host.querySelector("iframe")).toBeNull();
      expect(host.textContent).toContain("text details remain available");
    } finally {
      await act(async () => root.unmount());
      host.remove();
      await client.close().catch(() => undefined);
      await commands.stopConversationMcpFixture();
    }
  },
);

test("hidden result fences late availability discovery; mismatched declaration renders only retained text", async () => {
  fixture.agentId = "agent";
  fixture.workspaceId = "workspace";
  fixture.cwd = "root";
  fixture.status = "idle";
  fixture.allowed = true;
  fixture.owner = true;
  fixture.supported = true;
  fixture.connected = true;
  let resolveRegistry: (value: {
    servers: { name: string; transport: string }[];
  }) => void = () => {};
  const read = vi.fn();
  fixture.client = {
    reviewToolConnection: async () => matchingReview(),
    observeEvents: () => ({
      ready: Promise.resolve(),
      subscribe: () => () => {},
      release: async () => {},
    }),
    listMcpRegistry: () =>
      new Promise((resolve) => {
        resolveRegistry = resolve;
      }),
    listMcpApps: async () => [{ toolName: "different", resourceUri: "ui://validation/totals" }],
    readMcpApp: read,
  };
  const data = createDeferredCall();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRegistriesRoot(host);
  const render = async (visible: boolean) =>
    act(async () =>
      root.render(
        <PanelVisibilityProvider visible={visible}>
          <ConversationMcpToolRow serverId="host" agentId="agent" data={data}>
            <span>retained text</span>
          </ConversationMcpToolRow>
        </PanelVisibilityProvider>,
      ),
    );
  try {
    await render(true);
    expect(host.querySelector("button")).toBeNull();
    await render(false);
    await act(async () =>
      resolveRegistry({ servers: [{ name: "research-validation", transport: "http" }] }),
    );
    expect(read).not.toHaveBeenCalled();
    expect(host.querySelector("iframe")).toBeNull();
    await render(true);
    await act(async () =>
      resolveRegistry({ servers: [{ name: "research-validation", transport: "http" }] }),
    );
    expect(host.querySelector("button")).toBeNull();
    expect(host.textContent).not.toContain("MCP_APPS_READ_FAILED");
    expect(read).not.toHaveBeenCalled();
    expect(host.textContent).toContain("retained text");
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
function createDeferredCall(): AgentToolCallData {
  return {
    provider: "codex",
    callId: "call",
    name: "display only",
    status: "completed",
    error: null,
    metadata: {
      nativeMcp: {
        origin: "codex-mcpToolCall",
        server: "research-validation",
        tool: "validation_totals",
        callId: "call",
      },
    },
    detail: {
      type: "unknown",
      input: {},
      output: { content: [{ type: "text", text: "retained text" }] },
    },
  };
}
function matchingReview(): ToolDiagnosticReview {
  return {
    serverName: "research-validation",
    revision: "captured-config-revision",
    transport: "http",
    provenance: "saved-host-registry",
    launch: {
      agentId: "agent",
      provider: "codex",
      status: "matches",
      authentication: "not-established-by-sdk-probe",
      discovery: "native-discovery-not-reported",
    },
  };
}

test.each([false, true])(
  "opaque selected-provider alias shows UI guidance only for an advertised UI (%s), without host queries",
  async (advertised) => {
    const request = vi.fn();
    fixture.client = { reviewToolConnection: request, listMcpRegistry: request };
    const data = createDeferredCall();
    data.provider = "opaque-account-fixture";
    if (data.detail.type !== "unknown") throw new Error("fixture");
    if (advertised)
      data.detail.output = { _meta: { ui: { resourceUri: "ui://validation/totals" } } };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRegistriesRoot(host);
    try {
      await act(async () =>
        root.render(
          <ConversationMcpToolRow serverId="host" agentId="agent" data={data}>
            <span>retained text</span>
          </ConversationMcpToolRow>,
        ),
      );
      expect(
        host.textContent?.includes("Interactive tool UI unavailable for this connection"),
      ).toBe(advertised);
      expect(host.textContent).toContain("retained text");
      expect(host.querySelector("iframe")).toBeNull();
      expect(request).not.toHaveBeenCalled();
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  },
);

test.each(["old-peer", "sibling", "non-native", "missing-origin", "changed-after-read"] as const)(
  "alias %s retains readable text without accepting unqualified native UI",
  async (scenario) => {
    resetFixture();
    fixture.provider = "opaque-account-fixture";
    const data = createDeferredCall();
    data.provider = fixture.provider;
    if (data.detail.type !== "unknown") throw new Error("fixture");
    data.detail.output = {
      content: [{ type: "text", text: "Alpha: 1" }],
      _meta: { ui: { resourceUri: "ui://validation/totals" }, nativeMcpAdapter: "codex" },
    };
    if (scenario === "missing-origin") data.metadata = {};
    let reviews = 0;
    const read = vi.fn(async () => ({
      serverName: "research-validation",
      toolName: "validation_totals",
      resourceUri: "ui://validation/totals",
      mimeType: "text/html;profile=mcp-app",
      provenance: "tools/list → resources/read",
      html: "<h1>untrusted SDK-readable app</h1>",
    }));
    const review = vi.fn(async () => {
      const value = matchingReview();
      value.launch!.provider = scenario === "sibling" ? "sibling-account" : fixture.provider;
      if (scenario !== "old-peer" && scenario !== "non-native")
        value.launch!.nativeMcpAdapter = "codex";
      // One qualification review, then the explicit pre/post-read pair.
      if (scenario === "changed-after-read" && reviews++ >= 2) value.revision = "changed";
      return value;
    });
    const list = vi.fn(async () => [
      { toolName: "validation_totals", resourceUri: "ui://validation/totals" },
    ]);
    fixture.client = {
      reviewToolConnection: review,
      observeEvents: () => ({
        ready: Promise.resolve(),
        subscribe: () => () => {},
        release: async () => {},
      }),
      listMcpRegistry: async () => ({
        servers: [{ name: "research-validation", transport: "http" }],
      }),
      listMcpApps: list,
      readMcpApp: read,
    };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRegistriesRoot(host);
    try {
      await act(async () =>
        root.render(
          <ConversationMcpToolRow serverId="host" agentId="agent" data={data}>
            <ToolCallDetailsContent toolName={data.name} detail={data.detail} />
          </ConversationMcpToolRow>,
        ),
      );
      if (scenario === "changed-after-read") {
        await page.getByRole("button", { name: "Open interactive tool UI" }).click();
        await expect.poll(() => host.textContent).toContain("MCP_APPS_LAUNCH_MISMATCH");
        expect(read).toHaveBeenCalledTimes(1);
      } else {
        expect(host.querySelector("button")).toBeNull();
        expect(read).not.toHaveBeenCalled();
        expect(list).not.toHaveBeenCalled();
        expect(review).toHaveBeenCalledTimes(scenario === "missing-origin" ? 0 : 1);
        if (scenario !== "missing-origin")
          expect(host.textContent).toContain("Continue with the tool text");
      }
      expect(host.querySelector("iframe")).toBeNull();
      expect(host.textContent).toContain("Alpha");
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  },
);

test.each([
  "none",
  "other-tool",
  "other-resource",
  "ambiguous",
  "missing-server",
  "unsupported-transport",
  "discovery-failed",
] as const)("%s UI discovery leaves only the existing tool content", async (scenario) => {
  resetFixture();
  const read = vi.fn();
  const review = vi.fn();
  const list = vi.fn(async () => {
    if (scenario === "discovery-failed") throw new Error("fixture-only failure");
    if (scenario === "none") return [];
    const declaration = {
      toolName: scenario === "other-tool" ? "another_tool" : "validation_totals",
      resourceUri: "ui://validation/totals",
    };
    return scenario === "ambiguous" ? [declaration, declaration] : [declaration];
  });
  fixture.client = {
    observeEvents: () => ({
      ready: Promise.resolve(),
      subscribe: () => () => {},
      release: async () => {},
    }),
    listMcpRegistry: async () => ({
      servers:
        scenario === "missing-server"
          ? []
          : [
              {
                name: "research-validation",
                transport: scenario === "unsupported-transport" ? "stdio" : "http",
              },
            ],
    }),
    listMcpApps: list,
    reviewToolConnection: review,
    readMcpApp: read,
  };
  const data = createDeferredCall();
  if (scenario === "other-resource" && data.detail.type === "unknown")
    data.detail.output = { _meta: { ui: { resourceUri: "ui://different/resource" } } };
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRegistriesRoot(host);
  try {
    await act(async () =>
      root.render(
        <ConversationMcpToolRow serverId="host" agentId="agent" data={data}>
          <span>Existing tool text and details</span>
        </ConversationMcpToolRow>,
      ),
    );
    expect(list).toHaveBeenCalledTimes(
      ["missing-server", "unsupported-transport"].includes(scenario) ? 0 : 1,
    );
    expect(host.querySelector("button")).toBeNull();
    expect(host.querySelector("iframe")).toBeNull();
    expect(host.textContent).toBe("Existing tool text and details");
    expect(read).not.toHaveBeenCalled();
    expect(review).not.toHaveBeenCalled();
    if (scenario === "none") {
      for (const width of [390, 1280]) {
        await page.viewport(width, 850);
        await page.screenshot({
          path: `../../../../../../../output/conversation-ui-availability-20261010/text-only-${width}.png`,
        });
      }
    }
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

test("declaration-only UI is offered after discovery, removed on invalidation, and can reappear", async () => {
  resetFixture();
  let declared = true;
  let invalidate = () => {};
  const list = vi.fn(async () =>
    declared
      ? [
          {
            toolName: "validation_totals",
            resourceUri: "ui://validation/totals",
          },
        ]
      : [],
  );
  const read = vi.fn();
  const release = vi.fn(async () => {});
  fixture.client = {
    observeEvents: () => ({
      ready: Promise.resolve(),
      subscribe: (handlers: { update: () => void }) => {
        invalidate = handlers.update;
        return () => {};
      },
      release,
    }),
    listMcpRegistry: async () => ({
      servers: [{ name: "research-validation", transport: "http" }],
    }),
    listMcpApps: list,
    readMcpApp: read,
  };
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRegistriesRoot(host);
  try {
    await act(async () =>
      root.render(
        <ConversationMcpToolRow serverId="host" agentId="agent" data={createDeferredCall()}>
          <span>Existing tool text</span>
        </ConversationMcpToolRow>,
      ),
    );
    expect(host.textContent).toContain("Open interactive tool UI");
    expect(read).not.toHaveBeenCalled();
    declared = false;
    await act(async () => invalidate());
    expect(list).toHaveBeenCalledTimes(2);
    expect(host.textContent).toBe("Existing tool text");
    declared = true;
    await act(async () => invalidate());
    expect(host.textContent).toContain("Open interactive tool UI");
    expect(read).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    expect(release).toHaveBeenCalledTimes(3);
    host.remove();
  }
});

function resetFixture() {
  fixture.agentId = "agent";
  fixture.workspaceId = "workspace";
  fixture.cwd = "root";
  fixture.status = "idle";
  fixture.allowed = true;
  fixture.owner = true;
  fixture.supported = true;
  fixture.connected = true;
}

test("opening a UI removed since shared discovery keeps the result text-only", async () => {
  resetFixture();
  let declared = true;
  const read = vi.fn();
  fixture.client = {
    observeEvents: () => ({
      ready: Promise.resolve(),
      subscribe: () => () => {},
      release: async () => {},
    }),
    reviewToolConnection: async () => matchingReview(),
    listMcpRegistry: async () => ({
      servers: [{ name: "research-validation", transport: "http" }],
    }),
    listMcpApps: async () =>
      declared ? [{ toolName: "validation_totals", resourceUri: "ui://validation/totals" }] : [],
    readMcpApp: read,
  };
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRegistriesRoot(host);
  const data = createDeferredCall();
  try {
    await act(async () =>
      root.render(
        <>
          <div data-row="first">
            <ConversationMcpToolRow serverId="host" agentId="agent" data={data}>
              <span>First retained result</span>
            </ConversationMcpToolRow>
          </div>
          <ConversationMcpToolRow serverId="host" agentId="agent" data={data}>
            <span>Other retained result</span>
          </ConversationMcpToolRow>
        </>,
      ),
    );
    expect(host.querySelectorAll("button")).toHaveLength(2);
    declared = false;
    await page.getByRole("button", { name: "Open interactive tool UI" }).nth(0).click();
    await expect
      .poll(() => host.querySelector('[data-row="first"]')?.textContent)
      .toBe("First retained result");
    expect(host.querySelector('[data-row="first"] button')).toBeNull();
    expect(read).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

test.each([
  "different",
  "unknown",
  "missing",
  "unsupported",
  "unavailable",
  "changed-after-read",
] as const)("launch %s cannot mount the UI even when the SDK could read it", async (status) => {
  fixture.agentId = "agent";
  fixture.workspaceId = "workspace";
  fixture.cwd = "root";
  fixture.status = "idle";
  fixture.owner = true;
  fixture.allowed = true;
  fixture.connected = true;
  fixture.supported = true;
  let reviews = 0;
  const read = vi.fn(async () => ({
    serverName: "research-validation",
    toolName: "validation_totals",
    resourceUri: "ui://validation/totals",
    mimeType: "text/html;profile=mcp-app",
    provenance: "tools/list → resources/read",
    html: "<h1>SDK-readable app</h1>",
  }));
  fixture.client = {
    observeEvents: () => ({
      ready: Promise.resolve(),
      subscribe: () => () => {},
      release: async () => {},
    }),
    reviewToolConnection: async () => {
      const review = matchingReview();
      if (status === "changed-after-read") {
        if (reviews++ > 0) review.revision = "changed-config-revision";
      } else review.launch!.status = status;
      return review;
    },
    listMcpRegistry: async () => ({
      servers: [{ name: "research-validation", transport: "http" }],
    }),
    listMcpApps: async () => [
      { toolName: "validation_totals", resourceUri: "ui://validation/totals" },
    ],
    readMcpApp: read,
  };
  const data = createDeferredCall();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRegistriesRoot(host);
  try {
    await act(async () =>
      root.render(
        <ConversationMcpToolRow serverId="host" agentId="agent" data={data}>
          <span>retained text</span>
        </ConversationMcpToolRow>,
      ),
    );
    await page.getByRole("button", { name: "Open interactive tool UI" }).click();
    await expect.poll(() => host.textContent).toContain("MCP_APPS_LAUNCH_MISMATCH");
    expect(host.querySelector("iframe")).toBeNull();
    expect(host.textContent).toContain("retained text");
    expect(read).toHaveBeenCalledTimes(status === "changed-after-read" ? 1 : 0);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

test.each([
  "agent",
  "workspace",
  "root",
  "host",
  "hidden",
  "inactive",
  "disconnect",
  "owner",
  "readonly",
])(
  "pending resource cannot publish after %s change and its observer is released",
  async (change) => {
    fixture.allowed = true;
    fixture.agentId = "agent";
    fixture.workspaceId = "workspace";
    fixture.cwd = "root";
    fixture.status = "idle";
    fixture.owner = true;
    fixture.supported = true;
    fixture.connected = true;
    let finish: (value: unknown) => void = () => {};
    let readCalls = 0;
    const release = vi.fn(async () => {});
    fixture.client = {
      reviewToolConnection: async () => matchingReview(),
      observeEvents: () => ({ ready: Promise.resolve(), subscribe: () => () => {}, release }),
      listMcpRegistry: async () => ({
        servers: [{ name: "research-validation", transport: "http" }],
      }),
      listMcpApps: async () => [
        { toolName: "validation_totals", resourceUri: "ui://validation/totals" },
      ],
      readMcpApp: () => {
        ++readCalls;
        return new Promise((resolve) => {
          finish = resolve;
        });
      },
    };
    const data = createDeferredCall();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRegistriesRoot(host);
    const render = async (changed: boolean) =>
      act(async () =>
        root.render(
          <RetainedPanelActivity active={!(changed && change === "hidden")}>
            <ConversationMcpToolRow
              data={data}
              active={!(changed && change === "inactive")}
              serverId={changed && change === "host" ? "other" : "host"}
              agentId={changed && change === "agent" ? "other" : "agent"}
              workspaceId={changed && change === "workspace" ? "other" : "workspace"}
              workspaceRoot={changed && change === "root" ? "other" : "root"}
              readOnly={changed && change === "readonly"}
            >
              <span>retained text</span>
            </ConversationMcpToolRow>
          </RetainedPanelActivity>,
        ),
      );
    try {
      await render(false);
      await page.getByRole("button", { name: "Open interactive tool UI" }).click();
      await expect.poll(() => readCalls).toBe(1);
      if (change === "owner") fixture.owner = false;
      if (change === "disconnect") fixture.connected = false;
      await render(true);
      await act(async () =>
        finish({
          serverName: "research-validation",
          toolName: "validation_totals",
          resourceUri: "ui://validation/totals",
          mimeType: "text/html;profile=mcp-app",
          provenance: "tools/list → resources/read",
          html: "<h1>late untrusted HTML</h1>",
        }),
      );
      expect(host.querySelector("iframe")).toBeNull();
      expect(host.textContent).toContain("retained text");
      // Closed availability discovery and the explicitly opened resource each release ownership.
      expect(release).toHaveBeenCalledTimes(2);
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  },
);
