import { createElement, type ElementType } from "react";
import { flushSync } from "react-dom";
import { createRegistriesRoot } from "@/core-actions/testing";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { openLocalWebPreview } from "@/features/app-development/app-preview/links/open";
import { parseLocalWebUrl } from "@/features/app-development/app-preview/links/local-url";
import { AssistantMarkdownLink } from "./link";
import { AssistantFileLinkResolverProvider } from "./provider";

const calls = vi.hoisted(() => ({ external: vi.fn(), open: vi.fn() }));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: calls.external }));
vi.mock("@/hooks/use-file-download", () => ({ useFileDownload: () => vi.fn() }));
vi.mock("@/hooks/use-is-local-daemon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-is-local-daemon")>()),
  useIsLocalDaemon: () => false,
}));
vi.mock("@/workspace/desktop-open-targets", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/workspace/desktop-open-targets")>()),
  useDesktopOpenTargets: () => ({ targets: [], isAvailable: false }),
  openDesktopTarget: vi.fn(),
}));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: darkTheme, rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    withUnistyles: (Component: ElementType) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: typeof darkTheme) => object }) {
        return createElement(Component, { ...props, ...uniProps?.(darkTheme) });
      },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: object | ((theme: typeof darkTheme) => object)) =>
        typeof styles === "function" ? styles(darkTheme) : styles,
    },
  };
});

const container = document.createElement("div");
document.body.append(container);
const root = createRegistriesRoot(container);
const queryClient = new QueryClient();
afterEach(() => {
  flushSync(() => root.render(null));
  calls.open.mockReset();
  calls.external.mockReset();
});
afterAll(() => {
  root.unmount();
  container.remove();
  queryClient.clear();
});

for (const width of [390, 1200]) {
  test(`local documentation links use App Preview at ${width}px, including the context menu`, async () => {
    const { darkTheme } = await import("@/styles/theme");
    document.body.style.background = darkTheme.colors.surface1;
    container.style.padding = "24px";
    container.style.maxWidth = "680px";
    await i18n.changeLanguage("en");
    await page.viewport(width, 700);
    const source = {
      href: "http://localhost:3000/docs/guide.html?theme=dark#setup",
      text: "Preview the updated documentation and setup guide",
    };
    const onOpenWebUrl = (raw: string) => {
      const url = parseLocalWebUrl(raw);
      if (!url) return false;
      void openLocalWebPreview(
        {
          url,
          serverId: "mac",
          workspaceId: "project",
          workspaceKey: "mac:project",
          isCompact: width < 600,
          isLocalHost: false,
          isActive: () => true,
        },
        {
          listWorkspaceScripts: async () => ({
            workspaceId: "project",
            scripts: [
              {
                scriptName: "docs",
                type: "service",
                hostname: "docs.localhost",
                port: 3000,
                lifecycle: "running",
                health: "healthy",
                proxyUrl: null,
                exitCode: null,
                terminalId: null,
              },
            ],
          }),
          open: calls.open,
        },
      );
      return true;
    };
    flushSync(() =>
      root.render(
        <QueryClientProvider client={queryClient}>
          <AssistantFileLinkResolverProvider
            serverId="mac"
            workspaceRoot="/project"
            onOpenWebUrl={onOpenWebUrl}
          >
            <AssistantMarkdownLink
              source={source}
              style={{ color: darkTheme.colors.accent, fontSize: 18 }}
            >
              {source.text}
            </AssistantMarkdownLink>
            <AssistantMarkdownLink
              source={{ href: "https://example.com", text: "Public website" }}
              style={{ color: darkTheme.colors.accent }}
            >
              Public website
            </AssistantMarkdownLink>
          </AssistantFileLinkResolverProvider>
        </QueryClientProvider>,
      ),
    );
    await page.getByText(source.text, { exact: true }).click();
    await expect.poll(() => calls.open.mock.calls.length).toBe(1);
    expect(calls.open).toHaveBeenLastCalledWith(
      expect.objectContaining({
        remoteTarget: {
          serverId: "mac",
          workspaceId: "project",
          scriptName: "docs",
          initialPath: "/docs/guide.html?theme=dark#setup",
        },
      }),
    );
    expect(calls.external).not.toHaveBeenCalled();
    container
      .querySelector("a")!
      .dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: 100, clientY: 40 }));
    await expect.element(page.getByTestId("assistant-external-link-copy-link")).toBeVisible();
    await expect
      .poll(() => {
        let element = document.querySelector('[data-testid="assistant-external-link-copy-link"]');
        if (!element) return false;
        while (element) {
          if (getComputedStyle(element).opacity !== "1") return false;
          element = element.parentElement;
        }
        return true;
      })
      .toBe(true);
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    await Promise.all(
      document.getAnimations().map((animation) => animation.finished.catch(() => undefined)),
    );
    await page.screenshot({
      path: `../../../../../output/local-web-preview-links-20260929/link-menu-${width}.png`,
    });
    await page.getByTestId("assistant-external-link-open").click();
    await expect.poll(() => calls.open.mock.calls.length).toBe(2);
    await page.getByText("Public website", { exact: true }).click();
    expect(calls.external).toHaveBeenCalledWith("https://example.com");
  });
}
