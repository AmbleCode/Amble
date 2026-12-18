import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import type { ArtifactsAction, ArtifactsResult } from "@getpaseo/protocol/artifacts";
import { ArtifactDetail } from "./detail";
import type { ArtifactsPorts } from "./client";

const fixture = vi.hoisted(() => ({ theme: "dark" as "dark" | "light" }));
void i18n;

vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const theme = () => (fixture.theme === "light" ? lightTheme : darkTheme);
  return {
    StyleSheet: {
      create: (factory: unknown) =>
        typeof factory === "function"
          ? new Proxy({}, { get: (_target, key) => factory(theme())[key] })
          : factory,
    },
    withUnistyles:
      (Component: React.ElementType, mapping?: (theme: unknown) => object) =>
      ({ uniProps, ...props }: { uniProps?: (theme: unknown) => object }) => (
        <Component {...mapping?.(theme())} {...uniProps?.(theme())} {...props} />
      ),
    useUnistyles: () => ({
      theme: theme(),
      rt: { breakpoint: window.innerWidth < 720 ? "xs" : "md" },
    }),
    UnistylesRuntime: {
      get themeName() {
        return fixture.theme;
      },
      getTheme: theme,
    },
  };
});

vi.mock("@/components/markdown/renderer", () => ({
  MarkdownRenderer: ({ text }: { text: string }) => React.createElement("pre", null, text),
}));
vi.mock("./page/live-page", () => ({
  LivePage: ({ artifactId }: { artifactId: string }) =>
    React.createElement("div", { "data-testid": "live-page", "data-artifact": artifactId }),
}));

const artifact = {
  id: "artifact-1",
  kind: "html" as const,
  title: "Habit tracker",
  createdAt: "2026-11-15T12:00:00.000Z",
  updatedAt: "2026-11-15T12:00:00.000Z",
  archivedAt: null,
  versionCount: 1,
  currentVersionId: "artifact-1-v1",
  currentVersion: 1,
  currentContentHash: "a".repeat(64),
  contentBytes: 42,
};
const version = {
  id: "artifact-1-v1",
  artifactId: "artifact-1",
  version: 1,
  title: "Habit tracker",
  content: "<p>hello</p>",
  contentHash: "a".repeat(64),
  createdAt: "2026-11-15T12:00:00.000Z",
};

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

async function mount(published: ArtifactsPorts, onChanged = vi.fn(), onDeleted = vi.fn()) {
  await page.viewport(900, 700);
  const container = document.createElement("div");
  container.style.cssText = "height:640px;display:flex;flex-direction:column";
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <ArtifactDetail
        ports={published}
        artifactId={artifact.id}
        onChanged={onChanged}
        onDeleted={onDeleted}
      />,
    ),
  );
}

const gone = (): ArtifactsResult => ({
  kind: "error",
  code: "ARTIFACTS_NOT_FOUND",
  message: "This artifact is no longer available.",
});

test("an already removed published artifact shows the calm unavailable state", async () => {
  let sequence = 0;
  await mount({
    supports: () => true,
    supportsPageData: () => true,
    newRequestId: () => `test-${++sequence}`,
    request: async () => gone(),
  });
  await expect
    .element(page.getByText("This artifact is no longer available.", { exact: true }))
    .toBeVisible();
  expect(document.querySelector('[role="alert"]')).toBeNull();
  expect(document.body.textContent).not.toContain("ARTIFACTS_NOT_FOUND");
});

test("deleting an artifact while its viewer is open replaces it with the calm state", async () => {
  let removed = false;
  const seen: ArtifactsAction[] = [];
  let sequence = 0;
  await mount({
    supports: () => true,
    supportsPageData: () => true,
    newRequestId: () => `test-${++sequence}`,
    async request(request): Promise<ArtifactsResult> {
      seen.push(request.action);
      if (removed) return gone();
      return {
        kind: "artifact",
        artifact,
        version,
        versions: [version],
      };
    },
  });
  await expect.element(page.getByTestId("live-page")).toBeInTheDocument();
  removed = true;
  await act(async () => {
    await page.getByRole("button", { name: "Reload", exact: true }).click();
  });
  await expect
    .element(page.getByText("This artifact is no longer available.", { exact: true }))
    .toBeVisible();
  expect(document.querySelector('[data-testid="live-page"]')).toBeNull();
  expect(seen.some((action) => action.op === "get")).toBe(true);
});
