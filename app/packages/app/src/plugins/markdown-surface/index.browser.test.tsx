import React, { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Text } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { preloadMarkdownParser } from "react-native-enriched-markdown";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { AssistantFileLinkResolverProvider } from "@/assistant-file-links";
import { MarkdownRenderer } from "@/components/markdown/renderer";
import { ToastApiProvider } from "@/contexts/toast-api-context";
import { compileMarkdownMatcherPattern } from "@/markdown-matchers/pattern";
import type { InstalledPlugin } from "@/plugins/types";
import { createInstalledPlugin, disposeInstalledPlugin } from "@/test/installed-plugin";
import { PluginFreeMarkdown, PluginMarkdownSurface } from ".";

const installed = vi.hoisted(() => ({ plugins: [] as unknown[] }));

vi.mock("../registry", () => ({
  useInstalledPlugins: () => installed.plugins,
  pluginRegistry: { getSnapshot: () => installed.plugins },
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const NOOP_TOAST = { show: () => () => {}, copied: () => {}, error: () => {} };
const TEXT = "```chart\na,b\n```\n\nFix ENG-12 today.";
const onPress = vi.fn();

let root: Root;
let container: HTMLDivElement;
let plugin: InstalledPlugin;

beforeEach(async () => {
  vi.stubGlobal("React", React);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  await preloadMarkdownParser();
  plugin = createInstalledPlugin("host-a");
  plugin.codeBlockRenderers.push({
    id: "chart",
    languages: ["chart"],
    render: () => <Text testID="chart">drawn by plugin</Text>,
  });
  const compiled = compileMarkdownMatcherPattern(/\bENG-\d+\b/);
  if (!compiled.ok) throw new Error(compiled.problem);
  const { pattern } = compiled;
  plugin.markdownMatchers.push({ id: "issue", pattern, onPress });
  installed.plugins = [plugin];
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  act(() => root.unmount());
  container.remove();
  await disposeInstalledPlugin(plugin);
  onPress.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function render(content: ReactNode) {
  act(() =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <ToastApiProvider api={NOOP_TOAST}>
          <AssistantFileLinkResolverProvider>{content}</AssistantFileLinkResolverProvider>
        </ToastApiProvider>
      </QueryClientProvider>,
    ),
  );
}

const drawn = () => container.querySelector('[data-testid="chart"]');
const link = () =>
  [...container.querySelectorAll("a")].find((anchor) => anchor.textContent === "ENG-12");

describe("plugin Markdown surface", () => {
  it("lets the host's plugin draw its code block and press its match", async () => {
    render(
      <PluginMarkdownSurface serverId="host-a">
        <MarkdownRenderer text={TEXT} serverId="host-a" />
      </PluginMarkdownSurface>,
    );

    await vi.waitFor(() => expect(link()).toBeDefined());
    expect(drawn()?.textContent).toBe("drawn by plugin");
    // A matcher's link has no address to follow or copy.
    expect(link()?.getAttribute("href")).toBeNull();
    await act(() => userEvent.click(link()!));
    expect(onPress).toHaveBeenCalledWith(
      expect.objectContaining({ context: "global", match: { text: "ENG-12" } }),
    );
  });

  it.each([
    ["another host's Markdown", "host-b", false],
    ["a request waiting for an answer", "host-a", true],
  ])("shows %s as it was sent", async (_name, serverId, pluginFree) => {
    const markdown = <MarkdownRenderer text={TEXT} serverId="host-a" />;
    render(
      <PluginMarkdownSurface serverId={serverId}>
        {pluginFree ? <PluginFreeMarkdown>{markdown}</PluginFreeMarkdown> : markdown}
      </PluginMarkdownSurface>,
    );

    await vi.waitFor(() => expect(container.textContent).toContain("Fix ENG-12 today."));
    expect(container.textContent).toContain("a,b");
    expect(drawn()).toBeNull();
    expect(link()).toBeUndefined();
  });

  it("shows the code block again when a plugin's element throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    function Broken(): never {
      throw new Error("broken");
    }
    plugin.codeBlockRenderers[0] = { id: "chart", languages: ["chart"], render: () => <Broken /> };
    render(
      <PluginMarkdownSurface serverId="host-a">
        <MarkdownRenderer text={TEXT} serverId="host-a" />
      </PluginMarkdownSurface>,
    );

    await vi.waitFor(() => expect(container.textContent).toContain("a,b"));
  });
});
