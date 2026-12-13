import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import type { Artifact, ArtifactsResult, ArtifactVersion } from "@getpaseo/protocol/artifacts";
import { PageCard } from "./page";

vi.mock("react-i18next", () => {
  const t = (key: string, values?: Record<string, unknown>) =>
    String(values?.defaultValue ?? key).replace(/\{\{(\w+)\}\}/g, (_match, name: string) =>
      String(values?.[name] ?? name),
    );
  return {
    useTranslation: () => ({ t }),
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});

const send = vi.fn<() => Promise<ArtifactsResult | null>>();
vi.mock("../../artifacts/ports", () => ({
  createArtifactsPorts: () => ({
    supports: () => true,
    supportsPageData: () => true,
    newRequestId: () => "r",
    request: async () => ({ kind: "error", code: "ARTIFACTS_NOT_FOUND", message: "no" }),
  }),
}));
vi.mock("../../artifacts/client", () => ({ sendArtifactsAction: () => send() }));
vi.mock("../../artifacts/page/live-page", () => ({
  LivePage: ({ readOnly, artifactId }: { readOnly: boolean; artifactId: string }) =>
    React.createElement("div", {
      "data-testid": "live-page",
      "data-read-only": String(readOnly),
      "data-artifact": artifactId,
    }),
}));

const artifact = (over: Partial<Artifact> = {}): Artifact => ({
  id: "art-1",
  kind: "html",
  title: "Budget",
  createdAt: "2026-12-13T00:00:00Z",
  updatedAt: "2026-12-13T00:00:00Z",
  archivedAt: null,
  versionCount: 1,
  currentVersionId: "v2",
  currentVersion: 2,
  currentContentHash: "a".repeat(64),
  contentBytes: 40,
  ...over,
});
const version = (id = "v2"): ArtifactVersion => ({
  id,
  artifactId: "art-1",
  version: id === "v2" ? 2 : 1,
  title: "Budget",
  content: "<p>Hello</p>",
  contentHash: "b".repeat(64),
  createdAt: "2026-12-13T00:00:00Z",
});

const roots: Array<() => void> = [];
afterEach(() => {
  for (const unmount of roots.splice(0)) unmount();
  send.mockReset();
});

async function mount() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(<PageCard value={{ artifactId: "art-1" }} serverId="s" readOnly={false} />),
  );
  roots.push(() => {
    act(() => root.unmount());
    container.remove();
  });
  return container;
}

const settle = () => act(async () => {});

test("a published page runs in the reply from the same sandbox", async () => {
  send.mockResolvedValue({ kind: "artifact", artifact: artifact(), version: version() });
  const container = await mount();
  await settle();
  const live = container.querySelector('[data-testid="live-page"]') as HTMLElement;
  expect(live).not.toBeNull();
  expect(live.getAttribute("data-artifact")).toBe("art-1");
  expect(live.getAttribute("data-read-only")).toBe("false");
  expect(container.textContent).toContain("Budget");
});

test("an older version reads its data and cannot change it", async () => {
  send.mockResolvedValue({ kind: "artifact", artifact: artifact(), version: version("v1") });
  const container = await mount();
  await settle();
  const live = container.querySelector('[data-testid="live-page"]') as HTMLElement;
  expect(live.getAttribute("data-read-only")).toBe("true");
  expect(container.textContent).toContain("Read-only");
});

test("an archived page is read-only even at its newest version", async () => {
  send.mockResolvedValue({
    kind: "artifact",
    artifact: artifact({ archivedAt: "2026-12-13T01:00:00Z" }),
    version: version(),
  });
  const container = await mount();
  await settle();
  const live = container.querySelector('[data-testid="live-page"]') as HTMLElement;
  expect(live.getAttribute("data-read-only")).toBe("true");
});

test("an unreadable or non-page item says so instead of running anything", async () => {
  send.mockResolvedValue({ kind: "error", code: "ARTIFACTS_NOT_FOUND", message: "gone" });
  const first = await mount();
  await settle();
  expect(first.querySelector('[data-testid="live-page"]')).toBeNull();
  expect(first.textContent).toContain("could not be opened");

  send.mockResolvedValue({
    kind: "artifact",
    artifact: artifact({ kind: "markdown" }),
    version: version(),
  });
  const second = await mount();
  await settle();
  expect(second.querySelector('[data-testid="live-page"]')).toBeNull();
});
