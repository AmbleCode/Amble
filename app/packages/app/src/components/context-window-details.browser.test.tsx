// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AgentMetric } from "@getpaseo/protocol/agent-types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { ContextWindowDetails } from "./context-window-details";

const CONTEXT = { percentage: 40, usedTokens: 80_000, maxTokens: 200_000 };

let root: Root;
let host: HTMLDivElement;

beforeEach(async () => {
  await i18n.changeLanguage("en");
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function renderDetails(
  sessionMetrics: AgentMetric[],
  { withAgent = true, promptCacheWarmUntil = undefined as number | undefined } = {},
): void {
  act(() =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <ContextWindowDetails
          serverId={withAgent ? "server" : undefined}
          agentId={withAgent ? "agent" : undefined}
          context={CONTEXT}
          sessionCost="$1.20"
          sessionMetrics={sessionMetrics}
          promptCacheWarmUntil={promptCacheWarmUntil}
          showTitle
          refreshable={false}
        />
      </QueryClientProvider>,
    ),
  );
}

it("shows what the provider reports about the session", async () => {
  renderDetails([
    { label: "Model", value: "opus" },
    { label: "Requests", value: "12" },
  ]);

  await expect.element(page.getByText("Model")).toBeVisible();
  await expect.element(page.getByText("opus")).toBeVisible();
  await expect.element(page.getByText("Requests")).toBeVisible();
});

it("shows the session cost when no host agent usage replaces it", async () => {
  renderDetails([{ label: "Model", value: "opus" }], { withAgent: false });

  await expect.element(page.getByText("Session cost $1.20")).toBeVisible();
});

it("puts the token count on the percentage row and has no Inspect Context button", async () => {
  renderDetails([]);

  const percentage = page.getByText("40% used");
  const tokens = page.getByTestId("context-window-tokens");
  await expect.element(percentage).toBeVisible();
  await expect.element(tokens).toBeVisible();
  expect(tokens.element().textContent).toContain("80k / 200k tokens");
  expect(tokens.element().parentElement).toBe(percentage.element().parentElement?.parentElement);
  expect(page.getByRole("button", { name: "Inspect Context" }).elements()).toHaveLength(0);
});

it("leaves the cost to the provider when it reports one", async () => {
  renderDetails([{ label: "Cost", value: "$1.25" }]);

  await expect.element(page.getByText("$1.25")).toBeVisible();
  expect(page.getByText("Session cost $1.20").elements()).toHaveLength(0);
});

it("says whether the prompt cache is live, and nothing when the host has not reported it", async () => {
  renderDetails([], { promptCacheWarmUntil: Date.now() / 1000 + 180 });
  await expect.element(page.getByText(/Cache live/)).toBeVisible();

  renderDetails([], { promptCacheWarmUntil: Date.now() / 1000 - 1 });
  await expect.element(page.getByText("Cache cold")).toBeVisible();

  renderDetails([]);
  expect(page.getByTestId("prompt-cache-status").elements()).toHaveLength(0);
});
