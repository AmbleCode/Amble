import React, { act, createElement, StrictMode, type ElementType } from "react";
import type { AdaptiveModalSheetProps } from "@/components/adaptive-modal-sheet";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { unzipSync } from "fflate";
import { ReviewPacketSheet, type ReviewPacketSheetProps } from "./sheet";
import type { ReviewClient, ReviewScope } from "./model";
import { i18n } from "@/i18n/i18next";
import type { AttachmentMetadata } from "@/attachments/types";
import { useTestEvidenceStore, type TestEvidence } from "@/features/verification/project-tests";
import { strFromU8 } from "fflate";
import { attachPreviewErrorEvidence } from "@/features/app-development/preview-error-evidence";
import { createVerificationRunJournal } from "@/features/verification/verification-runs";
import type { ProjectReviewClient } from "@/features/review/review-presets";
import {
  verificationFixture,
  verificationMemoryStorage,
} from "@/features/verification/verification-runs/testing";

const fixture = vi.hoisted(() => ({ theme: "light", width: 1280, fontScale: 1 }));
const io = vi.hoisted(() => ({
  read: vi.fn(
    async (_input: { attachment: AttachmentMetadata }) =>
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZP4sAAAAASUVORK5CYII=",
  ),
  save: vi.fn(async (_bytes: Uint8Array) => undefined),
  preview: vi.fn(
    async () =>
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZP4sAAAAASUVORK5CYII=",
  ),
  release: vi.fn(async () => undefined),
}));
// Closes the sheet, toolbar and menu import loop, which importOriginal never finishes loading.
vi.mock("@/components/ui/menu/menu-surface", () => ({
  MenuSurface: () => null,
  useMenuSurface: () => null,
  isSubPageOpen: () => false,
}));
vi.mock("@/components/ui/menu/menu-item", () => ({
  MenuCheckboxItem: () => null,
  MenuHint: () => null,
  MenuItem: () => null,
  MenuLabel: () => null,
  MenuPage: () => null,
  MenuSeparator: () => null,
  MenuTextField: () => null,
  menuRowContentInset: () => 0,
}));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.width < 700,
}));
vi.mock("@/constants/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/platform")>()),
  getIsElectron: () => fixture.width < 700,
}));
vi.mock("@/attachments/store", () => ({
  getAttachmentStore: async () => ({
    encodeBase64: io.read,
    resolvePreviewUrl: io.preview,
    releasePreviewUrl: io.release,
  }),
}));
vi.mock("./export", () => ({ saveReviewArchive: io.save }));
vi.mock("expo-sharing", async () => {
  const web = (await import("expo-sharing/src/SharingNativeModule.web")).default;
  return { isAvailableAsync: web.isAvailableAsync, shareAsync: web.shareAsync };
});
// Draw the shipped Lucide glyphs through web SVG in this browser harness.
vi.mock("lucide-react-native", async () => import("lucide-react"));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const current = () => {
    const theme = fixture.theme === "dark" ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, value]) => [key, value * fixture.fontScale]),
      ),
    } as typeof theme;
  };
  return {
    StyleSheet: {
      ...NativeStyleSheet,
      create: (
        styles:
          | Record<string, unknown>
          | ((theme: ReturnType<typeof current>) => Record<string, unknown>),
      ) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              (typeof styles === "function" ? styles(current()) : styles)[key],
          },
        ),
    },
    withUnistyles: (
      Component: ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
  };
});
// Always the shipped AdaptiveModalSheet. At desktop widths this is the production web dialog. Below
// 700px the production path is the native bottom sheet, which this browser harness cannot host; the
// compact cases therefore use the sheet's own Electron `webOverlay` presentation as a layout stand-in
// (see the packet README). Nothing else in the modal, theme tokens, scroll or buttons is replaced.
vi.mock("@/components/adaptive-modal-sheet", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/components/adaptive-modal-sheet")>();
  return {
    ...original,
    AdaptiveModalSheet: (props: AdaptiveModalSheetProps) => (
      <original.AdaptiveModalSheet {...props} webOverlay={fixture.width < 700} />
    ),
  };
});
vi.mock("expo-router", () => ({
  useLocalSearchParams: () => ({}),
  useGlobalSearchParams: () => ({}),
  useSegments: () => [],
  useFocusEffect: () => undefined,
  usePathname: () => "/",
  router: { push: vi.fn() },
  useRouter: () => ({ push: vi.fn() }),
}));

const scope: ReviewScope = {
  serverId: "host",
  project: "Readable timer",
  computer: "Studio computer",
  cwd: "/project",
  workspaceId: "workspace-1",
};

// Synthetic screenshot attachment for layout checks; never used by product code.
function screenshotFixture(compact = false): string {
  const canvas = document.createElement("canvas");
  canvas.width = compact ? 320 : 720;
  canvas.height = 400;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#f6f7f9";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#252b35";
  context.fillRect(0, 0, canvas.width, 52);
  context.fillStyle = "#ffffff";
  context.font = "18px sans-serif";
  context.fillText("Browser fixture", 20, 33);
  context.fillStyle = "#202630";
  context.font = "24px sans-serif";
  context.fillText("Project overview", 24, 100);
  context.fillStyle = "#e2e6ec";
  for (let index = 0; index < 4; index++)
    context.fillRect(24, 128 + index * 56, canvas.width - 48, 36);
  context.fillStyle = "#326b9e";
  context.fillRect(24, 352, 116, 24);
  return canvas.toDataURL("image/png");
}

for (const theme of ["light", "dark"] as const) {
  for (const width of [1280, 390, 320]) {
    test(`approved grouped review layout and fixed footer ${theme} ${width}`, async () => {
      fixture.theme = theme;
      fixture.width = width;
      fixture.fontScale = width === 320 ? 1.35 : 1;
      await page.viewport(width, width === 1280 ? 1200 : 844);
      const runtime = healthyClient();
      const onReviewChanges = vi.fn();
      const onTryApp = vi.fn();
      const props = propsFor(runtime.client, {
        scope:
          width === 320
            ? {
                ...scope,
                project: "Project with a long name for enlarged text",
                computer: "Studio computer with a long name",
              }
            : scope,
        onReviewChanges,
        onTryApp,
        screenshots: [
          {
            id: "desktop-fixture",
            label: "Desktop preview (fixture)",
            dataUri: screenshotFixture(),
          },
          {
            id: "compact-fixture",
            label: "Compact preview (fixture)",
            dataUri: screenshotFixture(true),
          },
        ],
      });
      const { container } = mount(props, false);
      expect(runtime.getCheckoutStatus).not.toHaveBeenCalled();
      expect(runtime.verifyWorkspaceScripts).not.toHaveBeenCalled();
      for (const title of ["Results", "Code review", "Evidence"])
        expect(container.textContent).toContain(title);
      await expect
        .element(page.getByTestId("review-section-native-toggle"))
        .toHaveAttribute("aria-expanded", "false");
      await page.getByTestId("review-packet-capture").click();
      await expect.element(page.getByTestId("review-packet-export")).toBeVisible();
      await expect
        .element(page.getByTestId("review-section-preview-toggle"))
        .toHaveTextContent("HTTP 200");
      await expect
        .element(page.getByTestId("review-section-preview-toggle"))
        .toHaveTextContent("1 check · HTTP response only");
      await expect
        .element(page.getByTestId("review-section-files-toggle"))
        .toHaveTextContent("1 file");
      await expect
        .element(page.getByTestId("review-section-files-toggle"))
        .not.toHaveTextContent("1 files");
      const additions = page.getByTestId("review-section-additions-toggle");
      if (additions.element().getAttribute("aria-expanded") === "false") await additions.click();
      await page.getByTestId("review-packet-notes").fill("Check the navigation and spacing.");
      await page
        .getByRole("button", { name: "Include Desktop preview (fixture)", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Include Compact preview (fixture)", exact: true })
        .click();
      const thumbnail = page.getByTestId("review-image-preview-desktop-fixture").element();
      expect(thumbnail.getBoundingClientRect().width).toBeGreaterThanOrEqual(
        width < 700 ? 128 : 180,
      );
      if (width < 700) await additions.click();
      const footer = page.getByTestId("review-packet-footer").element();
      const before = footer.getBoundingClientRect();
      page
        .getByTestId("review-section-history-toggle")
        .element()
        .scrollIntoView({ block: "center" });
      const after = footer.getBoundingClientRect();
      expect(Math.abs(after.top - before.top)).toBeLessThanOrEqual(1);
      const bounds = container.getBoundingClientRect();
      for (const id of ["review-packet-export"]) {
        const box = page.getByTestId(id).element().getBoundingClientRect();
        expect(box.top).toBeGreaterThanOrEqual(bounds.top);
        expect(box.bottom).toBeLessThanOrEqual(bounds.bottom + 1);
        if (width < 700) expect(box.height).toBeGreaterThanOrEqual(44);
      }
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
      // Return the body to its capture/status header before recording the settled layout.
      page
        .getByTestId("review-packet-capture-toolbar")
        .element()
        .scrollIntoView({ block: "start" });
      expect(
        page.getByText("Preview", { exact: true }).element().getBoundingClientRect().height,
      ).toBeLessThan(40);
      await page.getByRole("dialog").screenshot({
        path: `../../../../../../../output/review-result-ui-20261024/implementation/captures/review-result-${theme}-${width}-20261024-r3.png`,
      });
      expect(onReviewChanges).not.toHaveBeenCalled();
      expect(onTryApp).not.toHaveBeenCalled();
      await expect.element(page.getByTestId("review-packet-changes")).not.toBeInTheDocument();
      await expect.element(page.getByTestId("review-packet-try")).not.toBeInTheDocument();
    });
  }
}

for (const width of [1280, 390]) {
  test(`saved runs remain reachable inside the real review modal ${width}`, async () => {
    fixture.width = width;
    fixture.theme = width === 390 ? "dark" : "light";
    await page.viewport(width, 844);
    const journal = createVerificationRunJournal(verificationMemoryStorage());
    const row = {
      ...verificationFixture(width + 10),
      scope: { ...scope, projectId: "history-project" },
    };
    await journal.save(row);
    const runtime = healthyClient();
    const client = {
      ...runtime.client,
      fetchWorkspaces: vi.fn(async () => ({
        entries: [
          { id: scope.workspaceId, projectId: "history-project", workspaceDirectory: scope.cwd },
        ],
        pageInfo: { hasMore: false, nextCursor: null },
      })),
      fetchAgent: vi.fn(async () => null),
      fetchAgentTimeline: vi.fn(),
      fetchAgentHistory: vi.fn(),
      readFile: vi.fn(),
      deleteFileEntry: vi.fn(),
      listTerminals: vi.fn(),
      createTerminal: vi.fn(),
    } as unknown as ReviewClient;
    const view = mount(
      propsFor(client, {
        verificationJournal: journal,
        verificationContext: { projectId: "history-project" },
      }),
    );
    await expect.element(page.getByTestId(`verification-run-${row.run.runId}`)).toBeVisible();
    await page.getByRole("button", { name: "Review this run", exact: true }).click();
    await expect.element(page.getByTestId("verification-run-latest")).toBeVisible();
    await expect
      .poll(() => page.getByTestId("review-test-evidence").element().textContent)
      .toContain("Content: unknown");
    expect(view.container.scrollWidth).toBeLessThanOrEqual(view.container.clientWidth);
  });
}
function healthyClient() {
  const getCheckoutStatus = vi.fn(async () => ({
    isGit: true,
    currentBranch: "improve-timer",
    error: null,
  }));
  const getCheckoutDiff = vi.fn(async () => ({
    files: [{ path: "src/timer.tsx", additions: 24, deletions: 6, status: "modified" }],
    error: null,
  }));
  const verifyWorkspaceScripts = vi.fn(async () => ({
    scripts: [
      {
        scriptName: "App preview",
        type: "service",
        lifecycle: "running",
        verification: { code: "HTTP_OK", httpStatus: 200 },
      },
    ],
    error: null,
  }));
  return {
    client: {
      getCheckoutStatus,
      getCheckoutDiff,
      verifyWorkspaceScripts,
    } as unknown as ReviewClient,
    getCheckoutStatus,
    getCheckoutDiff,
    verifyWorkspaceScripts,
  };
}

for (const width of [1280, 390, 320]) {
  test(`four metadata screenshot cards fit their preview controls ${width}`, async () => {
    fixture.width = width;
    fixture.theme = "dark";
    await page.viewport(width, 900);
    const screenshots = Array.from({ length: 4 }, (_, index) => ({
      id: `metadata-${index}`,
      label: `Recorded screenshot ${index + 1}`,
      metadata: {
        id: `metadata-${index}`,
        mimeType: "image/png",
        storageType: "web-indexeddb" as const,
        storageKey: `fixture-${index}`,
        byteSize: 68,
        createdAt: 0,
      },
    }));
    mount(propsFor(healthyClient().client, { screenshots }), false);
    const toggle = page.getByTestId("review-section-additions-toggle");
    if (toggle.element().getAttribute("aria-expanded") === "false") await toggle.click();
    for (const screenshot of screenshots) {
      const card = page.getByTestId(`review-image-card-${screenshot.id}`).element();
      const preview = page.getByTestId(`review-image-preview-${screenshot.id}`).element();
      expect(preview.getBoundingClientRect().right).toBeLessThanOrEqual(
        card.getBoundingClientRect().right,
      );
      expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth + 1);
    }
  });
}

test("disconnected review keeps removed shortcuts absent without dispatching navigation", async () => {
  const onReviewChanges = vi.fn();
  const onTryApp = vi.fn();
  mount(propsFor(null, { onReviewChanges, onTryApp }), false);
  await expect.element(page.getByTestId("review-packet-capture")).toBeDisabled();
  await expect.element(page.getByTestId("review-packet-changes")).not.toBeInTheDocument();
  await expect.element(page.getByTestId("review-packet-try")).not.toBeInTheDocument();
  expect(onReviewChanges).not.toHaveBeenCalled();
  expect(onTryApp).not.toHaveBeenCalled();
});
const mounts: { container: HTMLDivElement; root: Root }[] = [];
const consoleCollectors: ReturnType<typeof attachPreviewErrorEvidence>[] = [];
function mount(props: ReviewPacketSheetProps, expandDetails = true) {
  const container = document.createElement("div");
  container.dataset.testid = "review-packet-surface";
  Object.assign(container.style, {
    width: `${Math.min(fixture.width, 620)}px`,
    boxSizing: "border-box",
    padding: "16px",
    background: fixture.theme === "dark" ? "#18181b" : "#fff",
    color: fixture.theme === "dark" ? "#fafafa" : "#18181b",
  });
  document.body.append(container);
  const root = createRoot(container);
  const render = (next: ReviewPacketSheetProps) =>
    act(() => root.render(createElement(StrictMode, null, createElement(ReviewPacketSheet, next))));
  render(props);
  const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
  // Preserve the existing detail workflow cases; new UX tests below opt into
  // the actual collapsed initial view instead of changing production defaults.
  if (expandDetails && dialog) {
    act(() => {
      for (const toggle of dialog.querySelectorAll<HTMLElement>(
        '[data-testid^="review-section-"][data-testid$="-toggle"]',
      )) {
        if (toggle.getAttribute("aria-expanded") === "false") toggle.click();
      }
    });
  }
  mounts.push({ container, root });
  return { container: dialog, render };
}
const propsFor = (
  client: ReviewClient | null,
  overrides: Partial<ReviewPacketSheetProps> = {},
): ReviewPacketSheetProps => ({
  client,
  scope,
  visible: true,
  screenshots: [],
  onClose: vi.fn(),
  ...overrides,
});

for (const [theme, width] of [
  ["light", 1280],
  ["dark", 390],
  ["dark", 320],
] as const) {
  test(`short review layout retains folded notes and image selection ${theme} ${width}`, async () => {
    fixture.theme = theme;
    fixture.width = width;
    fixture.fontScale = width === 320 ? 1.35 : 1;
    await page.viewport(width, 844);
    const runtime = healthyClient();
    const props = propsFor(runtime.client, {
      onReviewChanges: vi.fn(),
      onTryApp: vi.fn(),
      screenshots: [
        {
          id: "checkout",
          label: "Checkout",
          dataUri:
            "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZP4sAAAAASUVORK5CYII=",
        },
      ],
    });
    const { container } = mount(props, false);
    expect(runtime.getCheckoutStatus).not.toHaveBeenCalled();
    expect(runtime.verifyWorkspaceScripts).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Review result");
    expect(container.textContent).not.toContain(i18n.t("reviewPacket.explanation"));
    await expect.element(page.getByTestId("review-packet-changes")).not.toBeInTheDocument();
    await expect.element(page.getByTestId("review-packet-try")).not.toBeInTheDocument();
    if (width >= 700) {
      await page.getByTestId("review-packet-capture").hover();
      await expect
        .element(page.getByTestId("review-packet-capture-help"))
        .toHaveTextContent(i18n.t("reviewPacket.captureHint"));
      expect(runtime.getCheckoutStatus).not.toHaveBeenCalled();
      expect(runtime.verifyWorkspaceScripts).not.toHaveBeenCalled();
      await page.getByTestId("review-section-additions-toggle").hover();
      await expect.element(page.getByTestId("review-packet-capture-help")).not.toBeInTheDocument();
      const button = page.getByTestId("review-packet-capture").element() as HTMLElement;
      button.blur();
      await userEvent.keyboard("{Tab}");
      button.focus();
      await expect.element(page.getByTestId("review-packet-capture-help")).toBeVisible();
    }
    if (width >= 700) await page.getByTestId("review-section-additions-toggle").click();
    await expect.element(page.getByTestId("review-packet-notes")).not.toBeVisible();
    await expect
      .element(page.getByTestId("review-section-additions-toggle"))
      .toHaveAttribute("aria-expanded", "false");
    await page.getByTestId("review-section-additions-toggle").click();
    await page.getByTestId("review-packet-notes").fill("Check this checkout flow");
    await page.getByRole("button", { name: "Include Checkout", exact: true }).click();
    await page.getByTestId("review-section-additions-toggle").click();
    await expect.element(page.getByTestId("review-packet-notes")).not.toBeVisible();
    await expect
      .element(page.getByTestId("review-section-additions"))
      .toHaveTextContent("1 selected");
    await page.getByTestId("review-section-additions-toggle").click();
    expect(page.getByTestId("review-packet-notes").element()).toHaveProperty(
      "value",
      "Check this checkout flow",
    );
    await expect
      .element(page.getByRole("button", { name: "Include Checkout", exact: true }))
      .toHaveAttribute("aria-selected", "true");
    await page.getByTestId("review-section-additions-toggle").click();
    await page.getByTestId("review-packet-capture").click();
    await expect.element(page.getByTestId("review-packet-capture-help")).not.toBeInTheDocument();
    expect(props.onReviewChanges).not.toHaveBeenCalled();
    expect(props.onTryApp).not.toHaveBeenCalled();
    await expect.element(page.getByTestId("review-packet-export")).toBeVisible();
    await page.getByTestId("review-packet-export").click();
    await expect.poll(() => io.save.mock.calls.length).toBe(1);
    const archive = unzipSync(io.save.mock.calls[0]![0]);
    const packet = JSON.parse(strFromU8(archive["review.json"]!));
    expect(packet.notes).toBe("Check this checkout flow");
    expect(packet.screenshots).toHaveLength(1);
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
    await page.getByRole("dialog").screenshot({
      path: `../../../../../../../output/review-result-ui-20261024/implementation/diagnostics/review-result-ux-${theme}-${width}.png`,
    });
  });
}
test("folding retains a started repair acknowledgement and selection for the same run", async () => {
  await seedEvidence();
  let complete!: () => void;
  const onRepair = vi.fn(
    (_text: string) =>
      new Promise<void>((resolve) => {
        complete = resolve;
      }),
  );
  const runtime = healthyClient();
  mount(propsFor(runtime.client, { onRepair }), false);
  await page.getByRole("button", { name: "Select Failed check 1", exact: true }).click();
  await page.getByTestId("review-test-repair").click();
  expect(onRepair).toHaveBeenCalledOnce();
  await page.getByTestId("review-section-tests-toggle").click();
  await expect.element(page.getByTestId("review-test-repair")).not.toBeVisible();
  await act(async () => {
    complete();
  });
  await page.getByTestId("review-section-tests-toggle").click();
  await expect
    .element(page.getByRole("button", { name: "Select Failed check 1", exact: true }))
    .toHaveAttribute("aria-selected", "true");
  await expect
    .element(page.getByTestId("review-test-evidence"))
    .toHaveTextContent("Added to your unsent draft.");
  expect(onRepair).toHaveBeenCalledOnce();
});

test("folded summaries distinguish known-empty evidence from denied recapture", async () => {
  const runtime = healthyClient();
  runtime.getCheckoutDiff.mockResolvedValue({ files: [], error: null });
  runtime.verifyWorkspaceScripts.mockResolvedValue({ scripts: [], error: null });
  mount(propsFor(runtime.client), false);
  const preview = page.getByTestId("review-section-preview-toggle");
  const files = page.getByTestId("review-section-files-toggle");
  if (files.element().getAttribute("aria-expanded") === "true") await files.click();
  if (files.element().getAttribute("aria-expanded") === "true") await files.click();
  await expect.element(preview).toHaveTextContent("Not captured");
  await expect.element(files).toHaveTextContent("Not captured");
  await page.getByTestId("review-packet-capture").click();
  await expect.element(preview).toHaveTextContent("0 checks");
  await expect.element(files).toHaveTextContent("0 files");
  await expect.element(preview).toHaveAttribute("aria-expanded", "false");
  await expect.element(files).toHaveAttribute("aria-expanded", "false");
  runtime.getCheckoutDiff.mockRejectedValueOnce(new Error("read denied"));
  runtime.verifyWorkspaceScripts.mockRejectedValueOnce(new Error("read denied"));
  await page.getByTestId("review-packet-capture").click();
  await expect.element(preview).toHaveTextContent("Unavailable");
  await expect.element(files).toHaveTextContent("Unavailable");
  await expect.element(preview).toHaveAttribute("aria-expanded", "true");
  await expect.element(files).toHaveAttribute("aria-expanded", "true");
  await preview.click();
  await files.click();
  await expect.element(preview).toHaveAttribute("aria-expanded", "false");
  await expect.element(files).toHaveAttribute("aria-expanded", "false");
  await expect.element(preview).toHaveTextContent("Unavailable");
  await expect.element(files).toHaveTextContent("Unavailable");
  expect(preview.element().textContent).not.toContain("0 checks");
  expect(files.element().textContent).not.toContain("0 files");
});

test("captured summaries distinguish one result from multiple results", async () => {
  const runtime = healthyClient();
  mount(propsFor(runtime.client), false);
  await page.getByTestId("review-packet-capture").click();
  await expect
    .element(page.getByTestId("review-section-preview-toggle"))
    .toHaveTextContent("1 check · HTTP response only");
  await expect.element(page.getByTestId("review-section-files-toggle")).toHaveTextContent("1 file");
  await expect
    .element(page.getByTestId("review-section-files-toggle"))
    .not.toHaveTextContent("1 files");
  runtime.getCheckoutDiff.mockResolvedValue({
    files: ["src/first.tsx", "src/second.tsx"].map((path) => ({
      path,
      additions: 1,
      deletions: 0,
      status: "modified",
    })),
    error: null,
  });
  runtime.verifyWorkspaceScripts.mockResolvedValue({
    scripts: ["First preview", "Second preview"].map((scriptName) => ({
      scriptName,
      type: "service",
      lifecycle: "running",
      verification: { code: "HTTP_OK", httpStatus: 200 },
    })),
    error: null,
  });
  await page.getByTestId("review-packet-capture").click();
  await expect
    .element(page.getByTestId("review-section-preview-toggle"))
    .toHaveTextContent("2 checks · HTTP response only");
  await expect
    .element(page.getByTestId("review-section-files-toggle"))
    .toHaveTextContent("2 files");
});

for (const [theme, width] of [
  ["light", 1280],
  ["dark", 320],
] as const) {
  for (const outcome of ["exported", "failed"] as const) {
    test(`export ${outcome} feedback stays visible and clears on reopen ${theme} ${width}`, async () => {
      fixture.theme = theme;
      fixture.width = width;
      fixture.fontScale = width === 320 ? 1.35 : 1;
      await page.viewport(width, 844);
      const runtime = healthyClient();
      const props = propsFor(runtime.client, {
        scope: {
          ...scope,
          project: "Project with a long name for enlarged text",
          computer: "Studio computer with a long name",
        },
      });
      const view = mount(props, false);
      await page.getByTestId("review-packet-capture").click();
      if (outcome === "failed") io.save.mockRejectedValueOnce(new Error("Synthetic save failure"));
      await page.getByTestId("review-packet-export").click();
      const feedback = page.getByTestId("review-packet-export-feedback");
      await expect.element(feedback).toHaveTextContent(i18n.t(`reviewPacket.${outcome}`));
      // The body is deliberately returned to its first rows, away from Evidence.
      page
        .getByTestId("review-packet-capture-toolbar")
        .element()
        .scrollIntoView({ block: "start" });
      await expect.element(feedback).toBeVisible();
      const footer = page.getByTestId("review-packet-footer").element();
      const footerBox = footer.getBoundingClientRect();
      const feedbackElement = feedback.element();
      const feedbackBox = feedbackElement.getBoundingClientRect();
      expect(footer.contains(feedbackElement)).toBe(true);
      expect(feedbackBox.top).toBeGreaterThanOrEqual(footerBox.top);
      expect(feedbackBox.bottom).toBeLessThanOrEqual(footerBox.bottom);
      expect(footerBox.top).toBeGreaterThanOrEqual(0);
      expect(footerBox.bottom).toBeLessThanOrEqual(window.innerHeight);
      expect(feedbackElement.scrollWidth).toBeLessThanOrEqual(feedbackElement.clientWidth + 1);
      expect(view.container.scrollWidth).toBeLessThanOrEqual(view.container.clientWidth + 1);
      for (const id of ["review-packet-export"]) {
        const box = page.getByTestId(id).element().getBoundingClientRect();
        expect(box.top).toBeGreaterThanOrEqual(footerBox.top);
        expect(box.bottom).toBeLessThanOrEqual(footerBox.bottom);
        if (width === 320) expect(box.height).toBeGreaterThanOrEqual(44);
      }
      await page.getByRole("dialog").screenshot({
        path: `../../../../../../../output/review-result-ui-20261024/implementation/captures/review-result-export-${outcome}-${theme}-${width}-20261024-r3.png`,
      });
      await page.getByTestId("review-packet-capture").click();
      await expect.element(feedback).not.toBeInTheDocument();
      if (outcome === "failed") io.save.mockRejectedValueOnce(new Error("Synthetic save failure"));
      await page.getByTestId("review-packet-export").click();
      await expect.element(feedback).toHaveTextContent(i18n.t(`reviewPacket.${outcome}`));
      await page.getByRole("button", { name: i18n.t("common.actions.close"), exact: true }).click();
      expect(props.onClose).toHaveBeenCalledTimes(1);
      view.render({ ...props, visible: false });
      view.render(props);
      await expect.element(page.getByTestId("review-packet-capture")).toBeVisible();
      await expect.element(feedback).not.toBeInTheDocument();
      await expect.element(page.getByTestId("review-packet-export")).not.toBeInTheDocument();
    });
  }
}

beforeAll(async () => {
  await i18n.changeLanguage("en");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  for (const collector of consoleCollectors.splice(0)) collector.dispose();
  useTestEvidenceStore.setState({ records: {} });
  for (const { root, container } of mounts.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
  fixture.theme = "light";
  fixture.width = 1280;
  fixture.fontScale = 1;
  io.read
    .mockReset()
    .mockResolvedValue(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZP4sAAAAASUVORK5CYII=",
    );
  io.save.mockReset().mockResolvedValue(undefined);
  io.preview.mockClear();
  io.release.mockClear();
});
function failedTestReceipt(): TestEvidence {
  const identity = { revision: "a".repeat(40), content: "b".repeat(64) };
  return {
    version: 1,
    runId: "a".repeat(32),
    reporter: "vitest-json",
    startedAt: "2026-10-08T08:00:00Z",
    finishedAt: "2026-10-08T08:01:00Z",
    status: "failed",
    exitCode: 1,
    counts: { passed: 4, failed: 2, skipped: 1, total: 7 },
    before: identity,
    after: identity,
    failures: [
      { id: "one", label: "Failed check 1", file: "src/timer.test.ts" },
      { id: "two", label: "Failed check 2", file: "src/other.test.ts" },
    ],
  };
}
for (const theme of ["light", "dark"])
  for (const width of [1280, 390]) {
    test(`review test evidence and selected repair draft ${theme} ${width}`, async () => {
      fixture.theme = theme;
      fixture.width = width;
      await page.viewport(width, 844);
      const receipt = failedTestReceipt();
      const run = {
        runId: receipt.runId,
        terminalId: "tests-terminal",
        path: `.lyre/review-evidence/${receipt.runId}.json`,
      };
      useTestEvidenceStore.getState().started(scope, run);
      useTestEvidenceStore.getState().received(scope, run.runId, receipt);
      useTestEvidenceStore
        .getState()
        .checked(scope, run.runId, { ...receipt.after!, content: "c".repeat(64) });
      const onRepair = vi.fn(async (_text: string) => undefined);
      const runtime = healthyClient();
      const { container } = mount(propsFor(runtime.client, { onRepair }));
      await page.getByTestId("review-packet-capture").click();
      await expect.poll(() => container.textContent).toContain("4 passed");
      await expect.element(page.getByTestId("review-test-repair")).toBeDisabled();
      const evidence = page.getByTestId("review-test-evidence").element();
      evidence.scrollIntoView({ block: "center" });
      await expect.poll(() => evidence.textContent).toContain("stale");
      await page.getByRole("button", { name: "Select Failed check 1", exact: true }).click();
      await page.getByTestId("review-test-repair").click();
      expect(onRepair).toHaveBeenCalledOnce();
      expect(onRepair.mock.calls[0]![0]).toContain("src/timer.test.ts");
      expect(onRepair.mock.calls[0]![0]).not.toContain("src/other.test.ts");
      expect(onRepair.mock.calls[0]![0]).toContain("stale");
      await expect.poll(() => evidence.textContent).toContain("unsent draft");
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
      await page.getByRole("dialog").screenshot({
        path: `../../../../../../../output/review-result-ui-20261024/implementation/diagnostics/real-modal-test-evidence-${theme}-${width}.png`,
      });
      await page.getByTestId("review-packet-export").click();
      await expect.poll(() => io.save.mock.calls.length).toBe(1);
      const archive = unzipSync(io.save.mock.calls[0]![0]);
      const exported = JSON.parse(strFromU8(archive["review.json"]!));
      expect(exported.testEvidence.result.exitCode).toBe(1);
      expect(exported.testEvidence.freshness).toBe("stale");
      expect(exported.testEvidence.result.counts.failed).toBe(2);
      expect(strFromU8(archive["review.md"]!)).toContain("Outcome: failed");
    });
  }

import { changedContentFingerprint } from "@/features/verification/project-tests";
test("authorized diff observation invalidates evidence, handles denial, and disposes when hidden", async () => {
  const receipt = failedTestReceipt();
  const baseline = {
    files: [{ path: "src/timer.ts", beforeContent: "old", afterContent: "new" }],
    error: null,
  };
  const fingerprint = changedContentFingerprint(baseline)!;
  const run = {
    runId: receipt.runId,
    terminalId: "tests-terminal",
    path: `.lyre/review-evidence/${receipt.runId}.json`,
  };
  useTestEvidenceStore.getState().started(scope, run, fingerprint);
  useTestEvidenceStore.getState().received(scope, run.runId, receipt);
  useTestEvidenceStore.getState().checked(scope, run.runId, receipt.after, receipt.finishedAt!);
  const runtime = healthyClient();
  let observer!: {
    snapshot(payload: typeof baseline): void;
    update(message: unknown): void;
    error(error: unknown): void;
  };
  const release = vi.fn(async () => undefined);
  const unsubscribe = vi.fn();
  runtime.client.observeCheckoutDiff = vi.fn(() => ({
    ready: Promise.resolve({ subscriptionId: "owned", ...baseline }),
    subscribe: (value: typeof observer) => {
      observer = value;
      value.snapshot(baseline);
      return unsubscribe;
    },
    release,
    subscriptionId: "owned",
  })) as unknown as NonNullable<ReviewClient["observeCheckoutDiff"]>;
  const initial = propsFor(runtime.client);
  const { container, render } = mount(initial);
  await expect.poll(() => container.textContent).toContain("Content: current");
  act(() =>
    observer.snapshot({
      ...baseline,
      files: [{ path: "src/timer.ts", beforeContent: "old", afterContent: "edited" }],
    }),
  );
  await expect.poll(() => container.textContent).toContain("Content: stale");
  act(() => observer.error(new Error("/private/credential-token")));
  await expect.poll(() => container.textContent).toContain("PROJECT_TESTS_EVIDENCE_UNAVAILABLE");
  expect(container.textContent).not.toContain("credential-token");
  const releasesBeforeHide = release.mock.calls.length;
  const detachesBeforeHide = unsubscribe.mock.calls.length;
  render({ ...initial, visible: false });
  expect(release).toHaveBeenCalledTimes(releasesBeforeHide + 1);
  expect(unsubscribe).toHaveBeenCalledTimes(detachesBeforeHide + 1);
});

test("missing or denied test receipts remain unknown beside successful HTTP evidence and preserve notes", async () => {
  const runtime = healthyClient();
  Object.assign(runtime.client, {
    readFile: vi.fn(async () => {
      throw new Error("/private/credential-token");
    }),
    createTerminal: vi.fn(),
    deleteFileEntry: vi.fn(),
    listTerminals: vi.fn(async () => ({ terminals: [] })),
  });
  const runId = "d".repeat(32);
  useTestEvidenceStore
    .getState()
    .started(scope, { runId, terminalId: "missing", path: `.lyre/review-evidence/${runId}.json` });
  const { container } = mount(propsFor(runtime.client));
  await page.getByTestId("review-packet-notes").fill("Keep these review notes");
  await page.getByTestId("review-packet-capture").click();
  await expect.poll(() => container.textContent).toContain("HTTP_OK");
  await expect.poll(() => container.textContent).toContain("PROJECT_TESTS_EVIDENCE_UNAVAILABLE");
  expect(container.textContent).toContain("Result not reported yet");
  expect(container.textContent).not.toContain("exit 0");
  expect(container.textContent).not.toContain("credential-token");
  expect(page.getByTestId("review-packet-notes").element()).toHaveProperty(
    "value",
    "Keep these review notes",
  );
});

let consoleSequence = 0;
function consoleFixture() {
  const id = ++consoleSequence;
  const targetScope: ReviewScope = {
    ...scope,
    serverId: `console-host-${id}`,
    workspaceId: `console-workspace-${id}`,
  };
  const guest = new EventTarget();
  const state = {
    presented: true,
    url: "http://localhost:5173",
    privateRemote: false,
    projectBound: true,
  };
  const collector = attachPreviewErrorEvidence(
    guest,
    { ...targetScope, browserId: `private-browser-${id}` },
    () => state,
    () => 1000,
  );
  consoleCollectors.push(collector);
  guest.dispatchEvent(
    Object.assign(new Event("console-message"), {
      level: 3,
      message:
        "TypeError: Cannot read properties of undefined sk-live-private-secret C:/private/credentials.env",
      line: 27,
      sourceId: "C:/private/credentials.env",
    }),
  );
  state.presented = false;
  collector.refresh();
  return { targetScope, state, collector, id };
}
for (const theme of ["light", "dark"])
  for (const width of [1280, 390]) {
    test(`actual console store capture draft and export ${theme} ${width}`, async () => {
      fixture.theme = theme;
      fixture.width = width;
      await page.viewport(width, 844);
      const source = consoleFixture(),
        runtime = healthyClient();
      const { attachAgentNote } = await import("@/features/app-development/app-preview");
      const { useDraftStore } = await import("@/stores/draft-store");
      const { useWorkspaceLayoutStore } = await import("@/stores/workspace-layout-store");
      const { buildDraftStoreKey } = await import("@/stores/draft-keys");
      const { buildWorkspaceTabPersistenceKey } = await import("@/workspace-tabs/model");
      const draftId = `console-repair-${source.id}`;
      const draftKey = buildDraftStoreKey({
        serverId: source.targetScope.serverId,
        agentId: "",
        draftId,
      });
      const workspaceKey = buildWorkspaceTabPersistenceKey(source.targetScope)!;
      useWorkspaceLayoutStore
        .getState()
        .openTab({ workspaceKey, target: { kind: "draft", draftId }, intent: "reveal" });
      useDraftStore.getState().saveDraftInput({
        draftKey,
        draft: { text: "My existing unsent request", attachments: [] },
      });
      let active = true;
      const onRepair = vi.fn(async (text: string) => {
        await attachAgentNote({
          serverId: source.targetScope.serverId,
          workspaceId: source.targetScope.workspaceId,
          compact: width < 700,
          text,
          isActive: () => active,
          isTargetAllowed: (target) => target.kind === "draft" && target.draftId === draftId,
        });
      });
      const { container } = mount(
        propsFor(runtime.client, { scope: source.targetScope, onRepair }),
      );
      await page.getByTestId("review-packet-notes").fill("Preserve my review notes");
      await page.getByTestId("review-packet-capture").click();
      const evidence = page.getByTestId("review-preview-errors").element();
      await expect.poll(() => evidence.textContent).toContain("Paused at capture");
      expect(evidence.textContent).toContain("Details redacted");
      expect(evidence.textContent).toContain("line 27");
      expect(evidence.textContent).not.toMatch(/sk-live|credentials|private-browser/);
      evidence.scrollIntoView({ block: "center" });
      await page.getByTestId("review-preview-errors-draft").click();
      await expect
        .poll(() => useDraftStore.getState().getDraftInput(draftKey)?.text)
        .toContain("PREVIEW_CONSOLE_ERROR_OBSERVED");
      expect(useDraftStore.getState().getDraftInput(draftKey)?.text).toContain(
        "My existing unsent request",
      );
      expect(useDraftStore.getState().getDraftInput(draftKey)?.text).toContain("unsent draft");
      expect(onRepair).toHaveBeenCalledOnce();
      await expect.poll(() => evidence.textContent).toContain("Added to your unsent draft");
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
      await page.getByRole("dialog").screenshot({
        path: `../../../../../../../output/review-result-ui-20261024/implementation/diagnostics/real-modal-console-${theme}-${width}.png`,
      });
      await page.getByTestId("review-packet-export").click();
      await expect.poll(() => io.save.mock.calls.length).toBe(1);
      const archive = unzipSync(io.save.mock.calls[0]![0]);
      const json = strFromU8(archive["review.json"]!),
        md = strFromU8(archive["review.md"]!);
      expect(JSON.parse(json).previewErrors.sources[0].availability).toBe("paused");
      expect(md).toContain("Local preview console observations");
      expect(md).toContain("line 27");
      expect(json + md).not.toMatch(/sk-live|credentials|private-browser|console-host/);
      expect(page.getByTestId("review-packet-notes").element()).toHaveProperty(
        "value",
        "Preserve my review notes",
      );
      active = false;
    });
  }

test("console draft actions fence duplicate clicks and late hidden feedback", async () => {
  const source = consoleFixture(),
    runtime = healthyClient();
  let complete!: () => void;
  const onRepair = vi.fn(
    (_text: string) =>
      new Promise<void>((resolve) => {
        complete = resolve;
      }),
  );
  const initial = propsFor(runtime.client, { scope: source.targetScope, onRepair });
  const { container, render } = mount(initial);
  await page.getByTestId("review-packet-capture").click();
  await expect.element(page.getByTestId("review-preview-errors-draft")).toBeVisible();
  const button = page.getByTestId("review-preview-errors-draft").element() as HTMLElement;
  act(() => {
    button.click();
    button.click();
  });
  expect(onRepair).toHaveBeenCalledOnce();
  render({ ...initial, visible: false });
  await act(async () => {
    complete();
  });
  expect(container.textContent).not.toContain("Added to your unsent draft");
  render({ ...initial, scope: { ...source.targetScope, cwd: "/other-project" }, visible: true });
  await page.getByTestId("review-packet-capture").click();
  const currentDialog = page.getByRole("dialog").element();
  await expect
    .poll(() => currentDialog.textContent)
    .toContain("Capture unavailable for this workspace");
  expect(currentDialog.querySelector('[data-testid="review-preview-errors-draft"]')).toBeNull();
});

test("an unsupported collector is unavailable rather than paused or healthy", async () => {
  const targetScope = {
    ...scope,
    serverId: "console-unsupported",
    workspaceId: "console-unsupported-workspace",
  };
  const collector = attachPreviewErrorEvidence(
    new EventTarget(),
    { ...targetScope, browserId: "private-unsupported-browser" },
    () => ({
      presented: true,
      url: "https://public.example",
      privateRemote: true,
      projectBound: true,
    }),
  );
  consoleCollectors.push(collector);
  const runtime = healthyClient();
  const { container } = mount(
    propsFor(runtime.client, { scope: targetScope, onRepair: vi.fn(async () => undefined) }),
  );
  await page.getByTestId("review-packet-capture").click();
  const section = page.getByTestId("review-preview-errors").element();
  await expect.poll(() => section.textContent).toContain("Unavailable at capture");
  await expect
    .element(page.getByTestId("review-section-console-toggle"))
    .toHaveTextContent("Unavailable");
  expect(section.textContent).not.toContain("Paused at capture");
  expect(section.textContent).toContain("No eligible console errors were observed");
  expect(section.textContent).toContain("not a health check");
  expect(container.querySelector('[data-testid="review-preview-errors-draft"]')).toBeNull();
});

// ---- Real appearance, scroll, visibility and viewport checks (additive; no source assertion removed) ----
async function seedEvidence() {
  const receipt = failedTestReceipt();
  const run = {
    runId: receipt.runId,
    terminalId: "tests-terminal",
    path: `.lyre/review-evidence/${receipt.runId}.json`,
  };
  useTestEvidenceStore.getState().started(scope, run);
  useTestEvidenceStore.getState().received(scope, run.runId, receipt);
  useTestEvidenceStore
    .getState()
    .checked(scope, run.runId, { ...receipt.after!, content: "c".repeat(64) });
}
const viewports = [
  { width: 1280, height: 844, name: "desktop" },
  { width: 1800, height: 3600, name: "captured-parent" },
  { width: 390, height: 844, name: "compact-overlay" },
] as const;
for (const theme of ["light", "dark"] as const)
  for (const viewport of viewports) {
    test(`real modal keeps evidence, Export and Close reachable inside the dialog ${theme} ${viewport.name}`, async () => {
      fixture.theme = theme;
      fixture.width = viewport.width;
      await page.viewport(viewport.width, viewport.height);
      await seedEvidence();
      const runtime = healthyClient();
      const { container } = mount(
        propsFor(runtime.client, { onRepair: vi.fn(async () => undefined) }),
      );
      await expect.poll(() => container.getBoundingClientRect().width).toBeGreaterThan(0);
      await page.getByTestId("review-packet-capture").click();
      await expect.poll(() => container.textContent).toContain("4 passed");
      const dialog = container.getBoundingClientRect();
      expect(dialog.left).toBeGreaterThanOrEqual(0);
      expect(dialog.right).toBeLessThanOrEqual(window.innerWidth + 1);
      expect(dialog.bottom).toBeLessThanOrEqual(window.innerHeight + 1);
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
      for (const testId of ["review-packet-export", "review-test-evidence"]) {
        const target = page.getByTestId(testId).element();
        target.scrollIntoView({ block: "center" });
        const box = target.getBoundingClientRect();
        expect(box.height, testId).toBeGreaterThan(0);
        expect(box.top, testId).toBeGreaterThanOrEqual(dialog.top - 1);
        expect(box.bottom, testId).toBeLessThanOrEqual(dialog.bottom + 1);
      }
      const close = page
        .getByRole("button", { name: i18n.t("reviewPacket.close"), exact: true })
        .first()
        .element();
      close.scrollIntoView({ block: "center" });
      expect(close.getBoundingClientRect().height).toBeGreaterThan(0);
      await page.getByRole("dialog").screenshot({
        path: `../../../../../../../output/review-result-ui-20261024/implementation/diagnostics/real-modal-reachable-${theme}-${viewport.name}.png`,
      });
    });
  }

test("hiding the real modal removes the dialog and preserves notes and evidence on reopen", async () => {
  fixture.width = 1280;
  await page.viewport(1280, 844);
  await seedEvidence();
  const runtime = healthyClient();
  const initial = propsFor(runtime.client);
  const { render } = mount(initial);
  await page.getByTestId("review-packet-notes").fill("Keep these notes");
  render({ ...initial, visible: false });
  await expect.poll(() => document.querySelector('[role="dialog"]')).toBeNull();
  render({ ...initial, visible: true });
  await expect.poll(() => document.querySelector('[role="dialog"]')).not.toBeNull();
  await expect
    .element(page.getByTestId("review-section-tests-toggle"))
    .toHaveTextContent(i18n.t("reviewPacket.tests", { defaultValue: "Tests" }));
  await expect.element(page.getByTestId("review-section-tests-toggle")).toHaveTextContent("failed");
  const additions = page.getByTestId("review-section-additions-toggle");
  if (additions.element().getAttribute("aria-expanded") === "false") await additions.click();
  await expect.element(page.getByTestId("review-packet-notes")).toHaveValue("Keep these notes");
  await expect
    .element(page.getByTestId("review-test-evidence"))
    .toHaveTextContent("4 passed · 2 failed · 1 skipped · 7 total");
  expect(
    useTestEvidenceStore.getState().records[
      JSON.stringify([scope.serverId, scope.cwd, scope.workspaceId])
    ]?.result,
  ).toEqual(failedTestReceipt());
  expect(initial.onClose).not.toHaveBeenCalled();
});

for (const [theme, width] of [
  ["light", 1280],
  ["dark", 390],
] as const) {
  test(`review entry retains qualified policy and all five checklist controls ${theme} ${width}`, async () => {
    fixture.theme = theme;
    fixture.width = width;
    await page.viewport(width, 1000);
    const runtime = healthyClient();
    const policy = {
      kind: "base" as const,
      revision: "policy-fixture",
      commit: "a".repeat(40),
      ref: "refs/remotes/origin/main",
    };
    const preset = {
      id: "fixture",
      version: 1,
      title: "Project review (fixture)",
      instructions: "Review scope and preserve drafts.",
      instructionFiles: [],
      documents: [],
      decisions: [],
      checks: (["lint", "type", "build", "test", "browser"] as const).map((kind) => ({
        kind,
        scriptName: kind,
      })),
    };
    const text = "Fixture pinned policy: review scope and preserve drafts.";
    const projectReview = vi.fn<ProjectReviewClient["projectReview"]>(async ({ input }) =>
      input.action === "preview"
        ? {
            preview: {
              presetId: preset.id,
              presetVersion: preset.version,
              policy,
              digest: "b".repeat(64),
              text,
              files: [],
              checks: preset.checks.map((check) => ({
                ...check,
                availability: "ready" as const,
                definitionRevision: "fixture-script",
              })),
            },
          }
        : {
            policy,
            document: {
              owner: "amble-review-presets" as const,
              version: 1 as const,
              presets: [preset],
            },
          },
    );
    const onRepair = vi.fn(async () => undefined);
    mount(
      propsFor({ ...runtime.client, projectReview } as ReviewClient & ProjectReviewClient, {
        onRepair,
      }),
      false,
    );
    expect(projectReview).not.toHaveBeenCalled();
    await page.getByTestId("review-policy-section-toggle").click();
    expect(projectReview).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Read saved presets", exact: true }).click();
    await page.getByRole("button", { name: "Preview saved policy", exact: true }).click();
    await expect.element(page.getByTestId("verification-checklist")).toBeVisible();
    for (const kind of ["lint", "type", "build", "test", "browser"]) {
      await expect.element(page.getByTestId(`verification-${kind}`)).toHaveTextContent("Not run");
    }
    expect(
      projectReview.mock.calls.every(
        ([request]) => request.workspaceId === scope.workspaceId && request.cwd === scope.cwd,
      ),
    ).toBe(true);
    expect(
      projectReview.mock.calls.some(([request]) => request.input.action === "checkStart"),
    ).toBe(false);
    await page.getByRole("button", { name: "Add policy to request", exact: true }).click();
    expect(onRepair).toHaveBeenCalledExactlyOnceWith(text);
    await page.getByTestId("review-policy-section-toggle").click();
    await expect.element(page.getByTestId("verification-checklist")).not.toBeInTheDocument();
    await page.getByTestId("review-policy-section-toggle").click();
    // The policy owner retires its qualified preview while hidden; revalidate explicitly.
    await page.getByRole("button", { name: "Preview saved policy", exact: true }).click();
    await expect.element(page.getByTestId("verification-checklist")).toBeVisible();
    page.getByTestId("verification-checklist").element().scrollIntoView({ block: "start" });
    await expect.element(page.getByTestId("review-packet-footer")).not.toBeInTheDocument();
    expect(page.getByRole("dialog").element().getBoundingClientRect().bottom).toBeLessThanOrEqual(
      window.innerHeight,
    );
    await page.getByRole("dialog").screenshot({
      path: `../../../../../../../output/review-result-ui-20261024/implementation/captures/review-result-policy-ready-${theme}-${width}-20261024-r3.png`,
    });
  });
  test(`default-base policy entry remains reachable with honest older host state ${theme} ${width}`, async () => {
    fixture.theme = theme;
    fixture.width = width;
    await page.viewport(width, 900);
    const runtime = healthyClient();
    mount(propsFor(runtime.client));
    await page.getByTestId("review-policy-section-toggle").click();
    await expect.element(page.getByTestId("review-presets-base")).toBeVisible();
    await expect.element(page.getByText(/Full Access is required/)).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Close", exact: true }).last())
      .toBeVisible();
    page.getByTestId("review-presets-base").element().scrollIntoView({ block: "start" });
    await page.screenshot({
      path: `../../../../../../../output/review-result-ui-20261024/implementation/captures/review-policy-entry-unavailable-${theme}-${width}-20261024-r3.png`,
      fullPage: true,
    });
  });
}
