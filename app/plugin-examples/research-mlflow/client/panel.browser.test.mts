import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { PluginRpcProvider } from "../../../packages/plugin/src/client/rpc-context";
import { PluginClientStateProvider } from "../../../packages/plugin/src/client/client-state";
import type { PluginWorkspaceSnapshot, PluginRpcContract } from "@amble/plugin";
import { z } from "zod";
import { darkTheme, lightTheme } from "../../../packages/app/src/styles/theme";
import { toPluginTheme } from "../../../packages/app/src/plugins/theme";
import { ExperimentsPanel } from "./panel";
import { createPanelState } from "./state";
import * as contracts from "../shared/contracts";

test("native Experiments panel works on desktop and compact with fenced results and retained scoped drafts", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  Object.assign(container.style, { height: "750px", display: "flex", flexDirection: "column" });
  document.body.appendChild(container);
  const root = createRoot(container);
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const state = createPanelState();
  let selectedWorkspace = "w",
    selectedHost = "host",
    visible = true,
    compact = false,
    light = false,
    denied = false,
    empty = false;
  let release!: () => void;
  let gate: Promise<void> | null = null;
  const connections = new Map<
    string,
    { origin: string; revision: string; authenticated: boolean }
  >();
  const fixtureInput = z.object({
    workspaceId: z.string(),
    origin: z.string().default(""),
    token: z.string().optional(),
    pageToken: z.string().optional(),
    runIds: z.array(z.string()).default([]),
  });
  const calls: Array<{ name: string; input: z.infer<typeof fixtureInput>; host: string }> = [];
  const wireRun = (id: string) => ({
    id,
    experimentId: "e",
    name: `Trial ${id} with a long readable research name`,
    status: "FINISHED",
    params: [{ key: "rate", value: id === "one" ? "0.01" : "0.02" }],
    metrics: [{ key: "loss", value: id === "one" ? 0.25 : 0.5, step: 2, timestamp: 1720000000000 }],
  });
  const workspace = (id: string) =>
    ({
      id,
      projectId: "p",
      name: `Workspace ${id} for experiment analysis`,
      archivingAt: null,
    }) as PluginWorkspaceSnapshot;
  const snapshots = new Map(["w", "w2"].map((id) => [id, workspace(id)]));
  const source = {
    subscribe: () => () => {},
    getWorkspace: (id: string) => snapshots.get(id)!,
    getAgent: () => null,
  };
  const invoke = async (name: string, raw: unknown) => {
    const input = fixtureInput.parse(raw);
    const host = selectedHost;
    const key = `${host}:${input.workspaceId}`;
    calls.push({ name, input, host });
    const wait = gate;
    if (wait) await wait;
    if (denied) throw new Error("private host-secret C:/private/path");
    let output: unknown;
    if (name === "connection_status") output = { connection: connections.get(key) ?? null };
    if (name === "configure_connection") {
      const connection = {
        origin: input.origin,
        revision: `revision-${calls.length}`,
        authenticated: Boolean(input.token),
      };
      connections.set(key, connection);
      output = { connection };
    }
    if (name === "disconnect_connection") {
      connections.delete(key);
      output = { connection: null };
    }
    if (name === "list_experiments")
      output = {
        experiments: empty
          ? []
          : [
              {
                id: "e",
                name: "Long experiment name comparing learning rates and training outcomes",
                lifecycle: "active",
              },
            ],
        nextPageToken: input.pageToken ? undefined : "e2",
      };
    if (name === "list_runs")
      output = {
        runs: empty ? [] : [wireRun("one"), wireRun("two")],
        nextPageToken: input.pageToken ? undefined : "r2",
      };
    if (name === "compare_runs") output = { runs: input.runIds.map(wireRun) };
    if (name === "metric_history")
      output = {
        metrics: [{ key: "loss", value: 0.25, step: 2, timestamp: 1720000000000 }],
        nextPageToken: input.pageToken ? undefined : "h2",
      };
    const contract = Object.values(contracts).find(
      (value) => value && typeof value === "object" && "name" in value && value.name === name,
    ) as PluginRpcContract;
    return contract.output.parse(output);
  };
  const render = async () => {
    await page.viewport(compact ? 390 : 1100, 850);
    container.style.width = compact ? "360px" : "960px";
    await act(async () =>
      root.render(
        createElement(
          QueryClientProvider,
          { client: cache },
          createElement(
            PluginClientStateProvider,
            { source },
            createElement(
              PluginRpcProvider,
              { invoke },
              createElement(ExperimentsPanel, {
                context: "workspace",
                workspaceId: selectedWorkspace,
                host: { id: selectedHost, label: `Computer ${selectedHost}` },
                layout: { compact, platform: "web", visible },
                theme: toPluginTheme(light ? lightTheme : darkTheme),
                state,
              }),
            ),
          ),
        ),
      ),
    );
  };
  const click = async (name: string | RegExp) =>
    act(async () => page.getByRole("button", { name, exact: typeof name === "string" }).click());
  try {
    await render();
    await expect.element(page.getByText("No tracking server connected.")).toBeVisible();
    await act(async () =>
      page
        .getByRole("textbox", { name: "Tracking server origin" })
        .fill("https://tracking.example.org"),
    );
    // Native secure text inputs intentionally have no textbox role in the browser.
    await act(async () => page.getByLabelText("Bearer token").fill("secret-submitted-once"));
    await click("Save connection");
    await expect.element(page.getByText("Configured: https://tracking.example.org")).toBeVisible();
    expect(calls.find((call) => call.name === "configure_connection")!.input.token).toBe(
      "secret-submitted-once",
    );
    expect(JSON.stringify(state.get(JSON.stringify(["host", "p", "w"])))).not.toContain(
      "secret-submitted-once",
    );
    await click(/^Open experiment/);
    await expect.element(page.getByRole("checkbox", { name: /Compare Trial one/ })).toBeVisible();
    await act(async () => page.getByRole("checkbox", { name: /Compare Trial one/ }).click());
    await act(async () => page.getByRole("checkbox", { name: /Compare Trial two/ }).click());
    await expect.element(page.getByText("Parameter: rate")).toBeVisible();
    await expect.element(page.getByText(/Trial one.*0.01/)).toBeVisible();
    await click(/^History loss for Trial one/);
    await expect.element(page.getByText("History: loss")).toBeVisible();
    await click("Next history page");
    await expect
      .poll(() => calls.some((c) => c.name === "metric_history" && c.input.pageToken === "h2"))
      .toBe(true);
    await page.screenshot({ path: "../evidence/desktop-dark.png", element: container });
    compact = true;
    light = true;
    await render();
    expect(container.scrollWidth).toBeLessThanOrEqual(360);
    await page.screenshot({ path: "../evidence/compact-light.png", element: container });
    await click("Configure connection");
    await expect.element(page.getByLabelText("Bearer token")).toHaveValue("");
    await act(async () =>
      page
        .getByRole("textbox", { name: "Tracking server origin" })
        .fill("https://draft.example.org"),
    );
    selectedWorkspace = "w2";
    await render();
    await expect
      .element(page.getByRole("textbox", { name: "Tracking server origin" }))
      .toHaveValue("");
    await act(async () =>
      page
        .getByRole("textbox", { name: "Tracking server origin" })
        .fill("https://other.example.org"),
    );
    selectedHost = "second";
    await render();
    await expect
      .element(page.getByRole("textbox", { name: "Tracking server origin" }))
      .toHaveValue("");
    selectedHost = "host";
    await render();
    await expect
      .element(page.getByRole("textbox", { name: "Tracking server origin" }))
      .toHaveValue("https://other.example.org");
    selectedWorkspace = "w";
    await render();
    await click("Configure connection");
    await expect
      .element(page.getByRole("textbox", { name: "Tracking server origin" }))
      .toHaveValue("https://draft.example.org");
    await expect.element(page.getByText("Parameter: rate")).toBeVisible();
    visible = false;
    await render();
    const before = calls.length;
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(calls.length).toBe(before);
    visible = true;
    await render();
    gate = new Promise((resolve) => {
      release = resolve;
    });
    await click("Refresh tracking data");
    await expect
      .element(page.getByRole("button", { name: "Refreshing tracking data…" }))
      .toBeVisible();
    selectedWorkspace = "w2";
    await render();
    release();
    gate = null;
    await expect.element(page.getByText("No tracking server connected.")).toBeVisible();
    expect(container.textContent).not.toContain("Parameter: rate");
    selectedWorkspace = "w";
    await render();
    denied = true;
    await click("Refresh tracking data");
    await expect.element(page.getByRole("alert")).toBeVisible();
    expect(container.textContent).not.toContain("host-secret");
    expect(container.textContent).not.toContain("Parameter: rate");
    await page.screenshot({ path: "../evidence/error.png", element: container });
    denied = false;
    empty = true;
    await click("Refresh tracking data");
    await expect.element(page.getByText("No active experiments on this page.")).toBeVisible();
    await click("Disconnect");
    await expect.element(page.getByText("No tracking server connected.")).toBeVisible();
    expect(container.textContent).not.toContain("Parameter: rate");
    denied = true;
    await click("Refresh connection");
    await expect.element(page.getByRole("alert")).toBeVisible();
    await expect
      .element(page.getByRole("textbox", { name: "Tracking server origin" }))
      .toHaveValue("https://draft.example.org");
    denied = false;
    await click("Save connection");
    await expect.element(page.getByText("Configured: https://draft.example.org")).toBeVisible();
    expect(container.textContent).not.toContain("Parameter: rate");
  } finally {
    await act(async () => root.unmount());
    state.clear();
    cache.clear();
    container.remove();
  }
});
