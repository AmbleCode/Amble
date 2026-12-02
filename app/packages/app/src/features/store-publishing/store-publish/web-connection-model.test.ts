import { afterEach, expect, test, vi } from "vitest";
import { createWebConnectionModel, type WebConnectionClient } from "./web-connection-model";

afterEach(() => vi.useRealTimers());

function harness() {
  const provider: Awaited<
    ReturnType<WebConnectionClient["inspectWebRelease"]>
  >["providers"][number] = {
    id: "vercel",
    label: "Vercel",
    configured: false,
    configPaths: [],
    cliInstalled: true,
    cliCommand: "vercel",
    linked: false,
    tokenSaved: false,
    installRecipeId: null,
    canDeploy: false,
    nextStep: null,
    detail: "",
    setup: { action: "login", status: "running", terminalId: "setup" },
  };
  const client: WebConnectionClient = {
    setupWebProvider: vi.fn<WebConnectionClient["setupWebProvider"]>().mockResolvedValue({
      status: "running",
      terminalId: "setup",
      message: "Finish setup",
    }),
    inspectWebRelease: vi.fn(async () => ({ providers: [provider] })),
  };
  const model = createWebConnectionModel("/project");
  const onProviders = vi.fn();
  model.setInputs({ client, visible: true, onProviders });
  return { model, client, onProviders };
}

test("polling runs only while the publishing sheet is visible", async () => {
  vi.useFakeTimers();
  const h = harness();
  await h.model.execute("vercel", "login");
  expect(h.client.inspectWebRelease).toHaveBeenCalledTimes(1);
  h.model.setInputs({ client: h.client, visible: false, onProviders: h.onProviders });
  await vi.advanceTimersByTimeAsync(10_000);
  expect(h.client.inspectWebRelease).toHaveBeenCalledTimes(1);
  h.model.setInputs({ client: h.client, visible: true, onProviders: h.onProviders });
  await vi.advanceTimersByTimeAsync(2000);
  expect(h.client.inspectWebRelease).toHaveBeenCalledTimes(2);
  h.model.close();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(h.client.inspectWebRelease).toHaveBeenCalledTimes(2);
});

test("an old connection's setup reply cannot update the replacement connection", async () => {
  const h = harness();
  let finish!: (result: Awaited<ReturnType<WebConnectionClient["setupWebProvider"]>>) => void;
  h.client.setupWebProvider = vi.fn(
    () =>
      new Promise<Awaited<ReturnType<WebConnectionClient["setupWebProvider"]>>>((resolve) => {
        finish = resolve;
      }),
  );
  const pending = h.model.execute("vercel", "login");
  h.model.setInputs({ client: { ...h.client }, visible: true, onProviders: h.onProviders });
  finish({ status: "running", terminalId: "old-connection", message: "old" });
  await pending;
  expect(h.model.getState().terminalId).toBeNull();
  expect(h.onProviders).not.toHaveBeenCalled();
  h.model.close();
});

test("a removed host setup clears its terminal and stops polling", async () => {
  vi.useFakeTimers();
  const h = harness();
  await h.model.execute("vercel", "login");
  h.client.inspectWebRelease = vi.fn(async () => ({ providers: [] }));
  await vi.advanceTimersByTimeAsync(2000);
  expect(h.model.getState()).toMatchObject({ running: false, terminalId: null });
  expect(h.model.getState().message).toMatch(/no longer active/);
  await vi.advanceTimersByTimeAsync(6000);
  expect(h.client.inspectWebRelease).toHaveBeenCalledTimes(1);
  h.model.close();
});

test("closing invalidates a late response without automatically repeating or cancelling login", async () => {
  const h = harness();
  let finish!: (result: Awaited<ReturnType<WebConnectionClient["setupWebProvider"]>>) => void;
  h.client.setupWebProvider = vi.fn(
    () =>
      new Promise<Awaited<ReturnType<WebConnectionClient["setupWebProvider"]>>>((resolve) => {
        finish = resolve;
      }),
  );
  const pending = h.model.execute("railway", "login");
  h.model.close();
  finish({ status: "running", terminalId: "closed", message: "old" });
  await pending;
  expect(h.model.getState().terminalId).toBeNull();
  expect(h.client.setupWebProvider).toHaveBeenCalledTimes(1);
});
