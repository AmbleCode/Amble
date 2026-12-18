import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import type { AgentToolCallData } from "@/types/stream";
import type { Theme } from "@/styles/theme";
import { ConversationMcpToolRow } from "./index";
const fixture = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/constants/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/platform")>()),
  isWeb: false,
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => ({ listMcpRegistry: fixture.request }),
  useHostRuntimeIsConnected: () => true,
}));
vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        host: {
          serverInfo: {
            permissions: ["daemon.manage"],
            features: { ownerAccountTransfer: true, mcpAppsReadOnly: true },
          },
        },
      },
    }),
}));
vi.mock("@getpaseo/highlight", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  darkHighlightColors: {},
  lightHighlightColors: {},
}));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: lightTheme, rt: {} }),
    StyleSheet: {
      create: (styles: Styles | ((theme: Theme) => Styles)) =>
        typeof styles === "function" ? styles(lightTheme) : styles,
    },
    withUnistyles: (component: unknown) => component,
  };
});
function nativeCall(): AgentToolCallData {
  return {
    provider: "codex",
    callId: "call",
    name: "display name",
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
test.each([
  ["codex", false],
  ["codex", true],
  ["opaque-native-account", false],
  ["opaque-native-account", true],
] as const)(
  "native device %s shows UI guidance only for an advertised UI (%s), without host requests",
  async (provider, advertised) => {
    const data = nativeCall();
    data.provider = provider;
    if (advertised && data.detail.type === "unknown")
      data.detail.output = { _meta: { ui: { resourceUri: "ui://validation/totals" } } };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () =>
        root.render(
          <ConversationMcpToolRow serverId="host" agentId="agent" data={data}>
            <span>retained text</span>
          </ConversationMcpToolRow>,
        ),
      );
      expect(host.textContent?.includes("available on desktop and web")).toBe(advertised);
      expect(host.textContent).toContain("retained text");
      expect(host.querySelector("iframe")).toBeNull();
      expect(fixture.request).not.toHaveBeenCalled();
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  },
);
