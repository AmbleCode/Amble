/* oxlint-disable typescript-eslint(no-explicit-any), eslint-plugin-react-perf(jsx-no-new-object-as-prop), oxc(no-map-spread) -- browser setup mocks platform seams and intentionally passes fixture clients and one modified fit once. */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { page } from "vitest/browser";
import { expect, test, vi } from "vitest";
import type { LocalModelRecommendationResult } from "@getpaseo/protocol/local-model-recommendation";
import { ModelRecommendationSection } from "./surface";

vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => true }));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: vi.fn() }));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet } = await import("react-native");
  const { darkTheme } = await import("@/styles/theme");
  return {
    StyleSheet: {
      ...StyleSheet,
      create: (factory: any) => (typeof factory === "function" ? factory(darkTheme) : factory),
    },
    useUnistyles: () => ({ theme: darkTheme, rt: {} }),
    withUnistyles: (Component: React.ElementType) => Component,
  };
});

const base: LocalModelRecommendationResult = {
  generatedAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
  hardware: {
    platform: "darwin",
    arch: "arm64",
    cpuCount: 10,
    totalMemoryBytes: 32 * 1024 ** 3,
    freeMemoryBytes: 16 * 1024 ** 3,
    accelerator: "apple-silicon",
    unifiedMemory: true,
  },
  budget: {
    totalMemoryBytes: 32 * 1024 ** 3,
    freeMemoryBytes: 16 * 1024 ** 3,
    budgetBytes: 8 * 1024 ** 3,
    limitedBy: "total",
    totalShare: 0.25,
    freeShare: 0.6,
  },
  recommendations: [],
  fallback: "remote",
  catalogVersion: "granite-4.2-2026-09",
  provisional: true,
};

const localResult: LocalModelRecommendationResult = {
  ...base,
  fallback: "local",
  recommendations: [
    {
      model: {
        id: "granite-4.2-3b-q4",
        family: "IBM Granite 4.2",
        tier: "3B",
        quantization: "Q4",
        qualityRank: 34,
        artifactBytes: 2.2 * 1024 ** 3,
        estimatedWorkingSetBytes: 3 * 1024 ** 3,
        contextLength: 131072,
        capabilities: { text: true, tools: true },
        referenceUrl: "https://example.com/granite",
      },
      headroomBytes: 5 * 1024 ** 3,
      reason: "Fits your 8.0 GB model memory budget.",
    },
  ],
};

async function render(
  recommendLocalModel: () => Promise<LocalModelRecommendationResult>,
  onOpenProviders?: () => void,
): Promise<{ container: HTMLDivElement; root: ReturnType<typeof createRoot> }> {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  container.style.width = "480px";
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <ModelRecommendationSection
        serverId="host"
        client={{ recommendLocalModel }}
        onOpenProviders={onOpenProviders}
      />,
    ),
  );
  return { container, root };
}

test("shows the best fitting local model", async () => {
  const { container, root } = await render(async () => localResult);
  try {
    await expect.element(page.getByText("Recommended for this computer")).toBeVisible();
    await expect.element(page.getByText("IBM Granite 4.2 3B · Q4")).toBeVisible();
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("suggests a configured remote provider when nothing fits", async () => {
  const { container, root } = await render(async () => ({
    ...base,
    remoteSuggestion: { providerId: "amble-ai", label: "Amble AI", kind: "managed" },
  }));
  try {
    await expect
      .element(page.getByText("A local model may be too slow on this computer"))
      .toBeVisible();
    await expect.element(page.getByText(/Amble AI/)).toBeVisible();
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("marks the recommended model already installed", async () => {
  const installed: LocalModelRecommendationResult = {
    ...localResult,
    recommendations: localResult.recommendations.map((fit, index) =>
      index === 0 ? { ...fit, installedModelId: "granite4.2:3b-q4_K_M" } : fit,
    ),
  };
  const { container, root } = await render(async () => installed);
  try {
    await expect
      .element(page.getByText("Already installed as granite4.2:3b-q4_K_M."))
      .toBeVisible();
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("offers provider setup when no local model fits", async () => {
  const onOpenProviders = vi.fn();
  const { container, root } = await render(async () => base, onOpenProviders);
  try {
    const setup = page.getByTestId("model-recommendation-provider-setup");
    await expect.element(setup).toBeVisible();
    await setup.click();
    expect(onOpenProviders).toHaveBeenCalledTimes(1);
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("shows an error when the host call rejects", async () => {
  const { container, root } = await render(async () => {
    throw new Error("host detail");
  });
  try {
    await expect
      .element(
        page.getByText("We couldn't check this computer's hardware. Reconnect and try again."),
      )
      .toBeVisible();
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
