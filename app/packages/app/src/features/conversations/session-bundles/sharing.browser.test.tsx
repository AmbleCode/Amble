import { createElement, type ElementType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useWindowDimensions, StyleSheet as NativeStyleSheet } from "react-native";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { SessionBundleSheet } from "./sheet";
import { SessionLinkViewer } from "./link-viewer";
import { serializeSessionBundle, type SessionBundle } from "./format";
import type { SessionLinkDependencies } from "./link-model";
import type { SessionBundleClient } from "./read";
import type { Theme } from "@/styles/theme";
import { i18n } from "@/i18n/i18next";

const fixture = vi.hoisted(() => ({ copied: "", dark: false, uiBase: null as number | null }));
vi.mock("expo-clipboard", () => ({
  setStringAsync: vi.fn(async (raw: string) => {
    fixture.copied = raw;
    return true;
  }),
}));
// The shared harness stubs lucide-react-native to render nothing. For visual evidence this
// file draws the same-named icons from lucide-react (the web build of the same icon set,
// already installed). Every name keeps the stub's export list; a name the web package
// lacks stays the empty stub. Product code and the shared config are unchanged.
vi.mock("lucide-react-native", async () => {
  const stub = await vi.importActual<Record<string, unknown>>("lucide-react-native");
  const web = (await import("lucide-react")) as unknown as Record<string, unknown>;
  return Object.fromEntries(Object.keys(stub).map((name) => [name, web[name] ?? stub[name]]));
});

let root: Root | null = null;
let container: HTMLDivElement | null = null;
afterEach(() => {
  root?.unmount();
  container?.remove();
  root = null;
  container = null;
  fixture.dark = false;
  vi.clearAllMocks();
});
function mount(element: ReturnType<typeof createElement>) {
  void i18n.changeLanguage("en");
  container = document.createElement("div");
  container.style.height = "100vh";
  document.body.appendChild(container);
  root = createRoot(container);
  root.render(element);
}
const record = {
  id: "a".repeat(32),
  title: "Selected conversation with a long but readable title",
  createdAt: "2026-10-16T12:00:00.000Z",
  expiresAt: "2026-10-17T12:00:00.000Z",
};
const url = `https://app.lyrestudio.net/share/${record.id}#${"s".repeat(43)}`;
const host = {
  fetchAgents: vi.fn(async () => ({
    entries: [{ agent: { id: "a", workspaceId: "w", title: record.title } }],
    pageInfo: { hasMore: false, nextCursor: null },
  })),
  fetchAgentTimeline: vi.fn(async () => ({
    agent: { id: "a", workspaceId: "w", title: record.title, provider: "codex", model: null },
    hasOlder: true,
    hasNewer: false,
    error: null,
    entries: [
      {
        timestamp: "now",
        item: { type: "user_message", text: 'Please review {"token":"sensitive"}' },
      },
      { timestamp: "now", item: { type: "reasoning", text: "private reasoning" } },
      {
        timestamp: "now",
        item: {
          type: "assistant_message",
          text: "A full readable selected answer that remains independent of its source computer.",
        },
      },
      {
        timestamp: "now",
        item: {
          type: "tool_call",
          status: "completed",
          detail: { type: "shell", command: "private command", output: "private output" },
        },
      },
    ],
  })),
} as unknown as SessionBundleClient;
const dependencies = (): SessionLinkDependencies => ({
  create: vi.fn(async () => ({ ...record, url })),
  list: vi.fn(async () => [record]),
  revoke: vi.fn(async () => {}),
  authorizeSource: vi.fn(async () => {}),
  requestId: () => "11111111-1111-4111-8111-111111111111",
  copy: vi.fn(async () => {}),
  open: vi.fn(async () => {}),
});
async function capture(name: string) {
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  await page.screenshot({
    path: `../../../../../../../output/fork-sharing-20261016/conversation-sharing/component02/${name}.png`,
  });
}
for (const width of [1200, 390])
  test(`selected browser link preview/create/copy/revoke is explicit at ${width}px`, async () => {
    await page.viewport(width, 950);
    fixture.dark = width === 1200;
    const sharing = dependencies();
    mount(
      createElement(SessionBundleSheet, {
        client: host,
        workspaceId: "w",
        onClose: () => {},
        sharing,
      }),
    );
    await page.getByTestId("session-bundle-kind-link").click();
    await page.getByTestId("session-bundle-conversation-a").click();
    expect(sharing.create).not.toHaveBeenCalled();
    expect(sharing.list).not.toHaveBeenCalled();
    await page.getByTestId("session-bundle-prepare").click();
    await expect
      .element(page.getByTestId("session-link-preview"))
      .toHaveTextContent("A full readable selected answer");
    expect(sharing.create).not.toHaveBeenCalled();
    await expect
      .element(page.getByTestId("session-link-preview"))
      .not.toHaveTextContent("private reasoning");
    await expect
      .element(page.getByTestId("session-link-preview"))
      .not.toHaveTextContent("private command");
    await expect
      .element(page.getByTestId("session-link-access-effect"))
      .toHaveTextContent("Anyone with the link");
    await page.getByTestId("session-bundle-entry-0").click();
    await expect
      .element(page.getByTestId("session-link-preview"))
      .not.toHaveTextContent("Please review");
    page.getByTestId("session-link-access-effect").element().scrollIntoView({ block: "center" });
    await capture(`share-${width}-review`);
    await page.getByTestId("session-link-create").click();
    await expect.element(page.getByTestId("session-link-created-url")).toHaveTextContent(url);
    expect(sharing.create).toHaveBeenCalledTimes(1);
    expect(sharing.copy).not.toHaveBeenCalled();
    const payload = vi.mocked(sharing.create).mock.calls[0][0];
    expect(JSON.parse(payload.bundle).transcript).toHaveLength(1);
    expect(payload.bundle).not.toMatch(/private reasoning|private command|sensitive|Please review/);
    await page.getByTestId("session-link-copy").click();
    expect(sharing.copy).toHaveBeenCalledExactlyOnceWith(url);
    await page.getByTestId("session-link-open").click();
    expect(sharing.open).toHaveBeenCalledExactlyOnceWith(url);
    await capture(`share-${width}-created`);
    await page.getByText("Manage your links", { exact: true }).click();
    await page.getByTestId("session-links-refresh").click();
    await page.getByTestId(`session-link-revoke-${record.id}`).click();
    expect(sharing.revoke).toHaveBeenCalledExactlyOnceWith(record.id);
    await expect.element(page.getByTestId("session-link-created-url")).not.toBeInTheDocument();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  });
for (const width of [1200, 390])
  test(`read-only browser snapshot renders hostile content inertly at ${width}px`, async () => {
    await page.viewport(width, 950);
    fixture.dark = width === 1200;
    const bundle: SessionBundle = {
      format: "amble-session-reference",
      version: 1,
      purpose: "human-review-only",
      exportedAt: new Date().toISOString(),
      title: record.title,
      provider: "codex",
      model: null,
      transcript: [
        {
          kind: "assistant_message",
          timestamp: "now",
          text:
            "<script>globalThis.stolen=true</script> ![remote](https://external.invalid/pixel) [run](javascript:alert(1))\nA long line " +
            "word ".repeat(50),
        },
      ],
      selection: { partial: true, description: "Selected visible messages" },
      workingTreeDiff: null,
      verification: [],
      redactions: 0,
    };
    const resolve = vi.fn(async () => ({
      bundle: serializeSessionBundle(bundle),
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
    }));
    mount(
      createElement(SessionLinkViewer, {
        id: record.id,
        secret: "s".repeat(43),
        client: { resolve },
      }),
    );
    await expect.element(page.getByTestId("session-link-snapshot")).toHaveTextContent("<script>");
    const snapshot = page.getByTestId("session-link-snapshot").element();
    expect(snapshot.querySelectorAll("img,iframe,script,a")).toHaveLength(0);
    expect((globalThis as { stolen?: boolean }).stolen).toBeUndefined();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    await capture(`share-${width}-viewer`);
    resolve.mockRejectedValueOnce(Error("revoked"));
    await page.getByText("Refresh conversation", { exact: true }).click();
    await expect
      .element(page.getByTestId("session-link-unavailable"))
      .toHaveTextContent("expired, revoked or unavailable");
    await expect.element(page.getByTestId("session-link-snapshot")).not.toBeInTheDocument();
    await capture(`share-${width}-unavailable`);
  });
// Test the actual themed sheet and controls in a browser-hosted Electron pane.
vi.mock("@/constants/platform", async () => ({
  ...(await vi.importActual("@/constants/platform")),
  isWeb: true,
  isNative: false,
  getIsElectron: () => true,
}));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme, darkTheme, FONT_SIZE } = await import("@/styles/theme");
  // Mirrors appearance/apply.ts scaleFontSize: the UI ramp scales from the authored ramp
  // by uiBaseFontSize / FONT_SIZE.base and rounds; content and code stay independent.
  const scaled = (base: Theme) => {
    if (fixture.uiBase === null) return base;
    const r = fixture.uiBase / FONT_SIZE.base;
    const fontSize = { ...base.fontSize };
    for (const key of ["sm", "base", "lg", "xl", "2xl", "3xl", "4xl"] as const)
      fontSize[key] = Math.round(FONT_SIZE[key] * r);
    return { ...base, fontSize };
  };
  const theme = () => scaled(fixture.dark ? darkTheme : lightTheme);
  return {
    useUnistyles: () => ({
      theme: theme(),
      rt: { breakpoint: useWindowDimensions().width < 600 ? "xs" : "lg" },
    }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    withUnistyles: (Component: ElementType, mapping?: (value: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (value: Theme) => object }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
    StyleSheet: {
      absoluteFillObject: NativeStyleSheet.absoluteFill,
      create: (styles: object | ((value: Theme) => object)) =>
        new Proxy(
          {},
          {
            get: (_target, key) =>
              (
                NativeStyleSheet.create(
                  typeof styles === "function" ? styles(theme()) : styles,
                ) as Record<string, unknown>
              )[String(key)],
          },
        ),
    },
  };
});
