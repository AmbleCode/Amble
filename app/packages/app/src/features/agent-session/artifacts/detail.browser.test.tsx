import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import type { ArtifactsAction, ArtifactsResult } from "@getpaseo/protocol/artifacts";
import { ArtifactDetail } from "./detail";
import type { ArtifactsPorts } from "./client";

const fixture = vi.hoisted(() => ({ theme: "dark" as "dark" | "light" }));

// Loads the catalogs so the actions render their translated labels, not raw keys.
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

const artifact = {
  id: "artifact-1",
  kind: "markdown" as const,
  title: "Q3 review",
  createdAt: "2026-11-15T12:00:00.000Z",
  updatedAt: "2026-11-15T12:00:00.000Z",
  archivedAt: null,
  versionCount: 2,
  currentVersionId: "artifact-1-v2",
  currentVersion: 2,
  currentContentHash: "a".repeat(64),
  contentBytes: 42,
};

const versions = [
  {
    id: "artifact-1-v1",
    artifactId: "artifact-1",
    version: 1,
    title: "Q3 review",
    content: "# Q3 review\nfirst draft",
    contentHash: "b".repeat(64),
    createdAt: "2026-11-14T12:00:00.000Z",
  },
  {
    id: "artifact-1-v2",
    artifactId: "artifact-1",
    version: 2,
    title: "Q3 review",
    content: "# Q3 review\nfinal numbers",
    contentHash: "a".repeat(64),
    createdAt: "2026-11-15T12:00:00.000Z",
  },
];

function ports(seen: ArtifactsAction[]): ArtifactsPorts {
  let sequence = 0;
  return {
    supports: () => true,
    newRequestId: () => `test-${++sequence}`,
    async request(request): Promise<ArtifactsResult> {
      const { action } = request;
      seen.push(action);
      switch (action.op) {
        case "list":
          return { kind: "list", artifacts: [artifact] };
        case "get":
          return {
            kind: "artifact",
            artifact,
            version:
              versions.find((version) => version.id === action.versionId) ??
              versions[versions.length - 1]!,
            versions,
          };
        case "archive":
          return {
            kind: "archived",
            artifact: { ...artifact, archivedAt: action.archived ? "2026-11-15" : null },
          };
        case "delete":
          return { kind: "deleted", artifactId: action.artifactId };
        default:
          return { kind: "error", code: "ARTIFACTS_INVALID", message: "unsupported" };
      }
    },
  };
}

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

test("a published item opens, switches versions and archives it", async () => {
  const seen: ArtifactsAction[] = [];
  const changed = vi.fn();
  await mount(ports(seen), changed);
  await expect.element(page.getByRole("heading", { name: "Q3 review", exact: true })).toBeVisible();
  await expect.element(page.getByText("final numbers")).toBeVisible();

  await act(async () => {
    await page.getByRole("button", { name: "Show version 1", exact: true }).click();
  });
  await expect.element(page.getByText("first draft")).toBeVisible();

  await act(async () => {
    await page.getByRole("button", { name: "Archive", exact: true }).click();
  });
  await expect.element(page.getByRole("button", { name: "Restore", exact: true })).toBeVisible();
  expect(seen.some((action) => action.op === "archive")).toBe(true);
  expect(changed).toHaveBeenCalledOnce();
});

test("an unanswered change says so and asks the list to read again", async () => {
  const base = ports([]);
  const changed = vi.fn();
  const deleted = vi.fn();
  await mount(
    {
      ...base,
      request: async (request) => {
        if (request.action.op === "delete") throw new Error("timeout");
        return base.request(request);
      },
    },
    changed,
    deleted,
  );
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect
    .element(page.getByText("The computer did not answer.", { exact: false }))
    .toBeVisible();
  expect(changed).toHaveBeenCalledOnce();
  expect(deleted).not.toHaveBeenCalled();
});

test("a computer that cannot be reached offers to try again", async () => {
  let online = false;
  const base = ports([]);
  await mount({ ...base, supports: () => online });
  await expect
    .element(page.getByText("This published item could not be opened.", { exact: false }))
    .toBeVisible();
  online = true;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect.element(page.getByText("final numbers")).toBeVisible();
});

const pageHtml = (label: string) => `<style>body{font:16px system-ui;padding:16px}</style>
<h2>Habit tracker ${label}</h2><p id="n">Loading</p>
<script>amble.storage.get("days").then(function (days) {
  document.getElementById("n").textContent = "Days kept: " + days;
  return amble.storage.set("opened", "${label}");
}).catch(function (error) { document.getElementById("n").textContent = error.message; });</script>`;

test("a page runs with its saved data, and an older version cannot change it", async () => {
  const seen: ArtifactsAction[] = [];
  const base = ports([]);
  const htmlArtifact = { ...artifact, kind: "html" as const, title: "Habit tracker" };
  const htmlVersions = [
    { ...versions[0]!, content: pageHtml("v1") },
    { ...versions[1]!, content: pageHtml("v2") },
  ];
  await mount({
    ...base,
    supportsPageData: () => true,
    async request(request): Promise<ArtifactsResult> {
      const { action } = request;
      seen.push(action);
      if (action.op === "get") {
        const version = htmlVersions.find((item) => item.id === action.versionId);
        return {
          kind: "artifact",
          artifact: htmlArtifact,
          version: version ?? htmlVersions[1]!,
          versions: htmlVersions,
        };
      }
      if (action.op === "data.get")
        return { kind: "data", artifactId: artifact.id, entries: [{ key: "days", value: "12" }] };
      return { kind: "data_changed", artifactId: artifact.id };
    },
  });
  const writes = () => seen.flatMap((action) => (action.op === "data.set" ? [action.value] : []));
  await expect.poll(writes, { timeout: 5000 }).toEqual(['"v2"']);

  await act(async () => {
    await page.getByRole("button", { name: "Show version 1", exact: true }).click();
  });
  await expect.element(page.getByText("Read-only", { exact: false })).toBeVisible();

  await act(async () => {
    await page.getByRole("button", { name: "Reload", exact: true }).click();
  });
  await expect
    .poll(() => seen.filter((action) => action.op === "data.get").length, { timeout: 5000 })
    .toBeGreaterThanOrEqual(3);
  expect(writes()).toEqual(['"v2"']);
});
