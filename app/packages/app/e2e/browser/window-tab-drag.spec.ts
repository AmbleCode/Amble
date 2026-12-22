import { test, expect, type Page } from "../support/fixtures";
import { buildHostWorkspaceRoute } from "../../src/utils/host-routes";

const dragType = "application/x-lyre-workspace-tab";
const eventName = "window-tab-drag-test";

// Real workspace UI, layout, drafts and native drag handlers. Only window IPC is substituted.
test("tabs move both ways between existing windows and retain unsent drafts", async ({
  page,
  withWorkspace,
  e2eWorkerClient,
}) => {
  test.setTimeout(180_000);
  const workspace = await withWorkspace({ prefix: "window-tab-drag-" });
  const agents = await Promise.all(
    ["First conversation", "Second conversation"].map((title) =>
      e2eWorkerClient.createAgent({
        provider: "mock",
        cwd: workspace.repoPath,
        workspaceId: workspace.workspaceId,
        title,
      }),
    ),
  );
  // Printed only when the test fails, so a rejected move names its own cause.
  const started = Date.now();
  const diagnostics: string[] = [];
  const watch = (target: Page, name: string) => {
    target.on("console", (message) => {
      const text = message.text();
      if (message.type() === "error" || /LYRE_TAB|Could not move/.test(text))
        diagnostics.push(`${Date.now() - started}ms ${name} ${message.type()} ${text}`);
    });
    target.on("pageerror", (error) =>
      diagnostics.push(`${Date.now() - started}ms ${name} pageerror ${error.message}`),
    );
  };
  watch(page, "main");
  const pending = new Map<
    string,
    { source: Page; target?: Page; route: string; paneId?: string; index?: number }
  >();
  const emit = (target: Page, name: string, value: unknown) =>
    target.evaluate(
      ({ eventName: innerEventName, name: innerName, value: innerValue }) =>
        window.dispatchEvent(
          new CustomEvent(innerEventName, { detail: { name: innerName, value: innerValue } }),
        ),
      { eventName, name, value },
    );
  let child: Page | undefined;
  const install = async (target: Page, token: string | null) => {
    await target.exposeFunction(
      "tabWindowAction",
      async (
        action: string,
        value: {
          token: string;
          route: string;
          paneId?: string;
          index?: number;
          accepted?: boolean;
        },
      ) => {
        diagnostics.push(`${Date.now() - started}ms harness ${action} ${JSON.stringify(value)}`);
        if (action === "prepare") pending.set(value.token, { source: target, route: value.route });
        if (action === "drop") {
          const drag = pending.get(value.token)!;
          expect(drag.route).toBe(value.route);
          expect(drag.source).not.toBe(target);
          expect(drag.target).toBeUndefined();
          Object.assign(drag, { target, paneId: value.paneId, index: value.index });
          await emit(drag.source, "workspace-tabs-drop", value);
        }
        if (action === "end") return Boolean(pending.get(value.token)?.target);
        if (action === "transfer") {
          const drag = pending.get(value.token)!;
          expect(drag.source).toBe(target);
          await emit(drag.target!, "workspace-tabs-reattach", {
            ...value,
            paneId: drag.paneId,
            index: drag.index,
          });
        }
        if (action === "reattach") {
          pending.set(value.token, { source: target, target: page, route: value.route });
          await emit(page, "workspace-tabs-reattach", value);
        }
        if (action === "receipt") {
          const transfer = pending.get(value.token)!;
          expect(transfer.target).toBe(target);
          await emit(transfer.source, "workspace-tabs-receipt", value);
        }
        if (action === "complete" || action === "cancel") pending.delete(value.token);
        if (action === "detach") {
          child = await page.context().newPage();
          pending.set(value.token, { source: target, target: child, route: value.route });
          await install(child, value.token);
          watch(child, "detached");
          // The desktop host returns once the window exists; the page loads on its own and
          // answers through the transfer receipt, so a slow first load must not hold this call.
          void child.goto(new URL(value.route, page.url()).href).catch(() => undefined);
        }
        if (action === "close")
          setTimeout(() => {
            void target.close();
          }, 0);
        return undefined;
      },
    );
    await target.addInitScript(
      ({ token: innerToken, eventName: innerEventName }) => {
        const call = (action: string, value: unknown) =>
          (
            window as unknown as { tabWindowAction(action: string, value: unknown): Promise<never> }
          ).tabWindowAction(action, value);
        window.ambleDesktop = {
          platform: "win32",
          windowChromeMode: "custom-windows",
          invoke: async (command) =>
            command === "get_desktop_settings"
              ? {
                  daemon: { manageBuiltInDaemon: false, keepRunningAfterQuit: true },
                  interfaceZoom: 100,
                }
              : null,
          events: {
            on: (name, handler) => {
              const listener = (event: Event) => {
                const detail = (event as CustomEvent).detail;
                if (detail.name === name) handler(detail.value);
              };
              window.addEventListener(innerEventName, listener);
              return () => window.removeEventListener(innerEventName, listener);
            },
          },
          window: {
            detachedTabToken: innerToken,
            prepareTabDrag: (value) => call("prepare", value),
            dropTab: (value) => call("drop", value),
            endTabDrag: (actionToken) => call("end", { token: actionToken }),
            transferTabs: (value) => call("transfer", value),
            acknowledgeTabs: (value) => call("receipt", value),
            tabTransfersReady: async () => undefined,
            openDetachedTab: (value) => call("detach", value),
            reattachTabs: (value) => call("reattach", value),
            cancelDetachedTab: (actionToken) => call("cancel", { token: actionToken }),
            completeDetachedTab: (actionToken) => call("complete", { token: actionToken }),
            getCurrentWindow: () => ({
              close: () => call("close", null),
              isFullscreen: async () => false,
              isMaximized: async () => false,
              onResized: () => () => undefined,
            }),
          },
        };
      },
      { token, eventName },
    );
  };
  await install(page, null);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(buildHostWorkspaceRoute(process.env.E2E_SERVER_ID!, workspace.workspaceId));
  const tab = (target: Page, id: string) =>
    target.getByTestId(`workspace-tab-agent_${id}`).filter({ visible: true }).first();
  const composer = (target: Page) =>
    target.locator("textarea[data-composer-input]").filter({ visible: true }).first();
  await expect(tab(page, agents[0].id)).toBeVisible();
  await expect(tab(page, agents[1].id)).toBeVisible();
  await tab(page, agents[0].id).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move to new window", exact: true }).click();
  await expect.poll(() => Boolean(child)).toBe(true);
  const detached = child!;
  try {
    await detached.setViewportSize({ width: 1000, height: 760 });
    // A second window loads the whole app again; give a loaded runner room to finish.
    await expect(tab(detached, agents[0].id)).toBeVisible({ timeout: 60_000 });
    await tab(page, agents[1].id).click();
    await composer(page).fill("Keep this unsent text while moving windows");
    const move = async (source: Page, destination: Page, id: string) => {
      const chip = source
        .locator(`[data-workspace-tab-id="agent_${id}"]`)
        .filter({ visible: true })
        .first();
      await expect(chip).toHaveAttribute("draggable", "true");
      const pendingBefore = pending.size;
      const payload = await chip.evaluate((element, innerDragType) => {
        const dataTransfer = new DataTransfer();
        element.dispatchEvent(
          new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer }),
        );
        return dataTransfer.getData(innerDragType);
      }, dragType);
      expect(payload).not.toBe("");
      // The dragstart handler registers the transfer through the host asynchronously; keep the
      // pointer on the tab until it has, as a real drag does.
      await expect.poll(() => pending.size).toBeGreaterThan(pendingBefore);
      await destination
        .getByTestId("workspace-tabs-row")
        .filter({ visible: true })
        .first()
        .evaluate(
          (element, { payload: innerPayload, dragType: innerDragType }) => {
            const dataTransfer = new DataTransfer();
            dataTransfer.setData(innerDragType, innerPayload);
            const rect = element.getBoundingClientRect();
            const event = {
              bubbles: true,
              cancelable: true,
              dataTransfer,
              clientX: rect.right - 8,
              clientY: rect.top + rect.height / 2,
            };
            element.dispatchEvent(new DragEvent("dragover", event));
            element.dispatchEvent(new DragEvent("drop", event));
          },
          { payload, dragType },
        );
      // The move round-trips through the daemon and both windows; give a loaded runner room.
      await expect(tab(destination, id)).toBeVisible({ timeout: 45_000 });
      await expect(tab(source, id)).toHaveCount(0, { timeout: 30_000 });
      await expect.poll(() => pending.size, { timeout: 30_000 }).toBe(0);
      for (const target of [source, destination])
        await expect(
          target.getByText("Could not move the tab. It remains in the original window.", {
            exact: true,
          }),
        ).toHaveCount(0);
    };
    await move(page, detached, agents[1].id);
    await expect(composer(detached)).toHaveValue("Keep this unsent text while moving windows");
    await composer(detached).fill("Updated in the detached window");
    await move(detached, page, agents[1].id);
    await expect(composer(page)).toHaveValue("Updated in the detached window");
    await expect(tab(detached, agents[0].id)).toBeVisible();
    await detached.getByTestId("reattach-panels").click();
    await expect(tab(page, agents[0].id)).toBeVisible();
    await expect(tab(page, agents[1].id)).toBeVisible();
    await expect.poll(() => detached.isClosed()).toBe(true);
  } catch (error) {
    console.log("TAB-DRAG DIAGNOSTICS\n" + diagnostics.join("\n"));
    throw error;
  } finally {
    await detached.close().catch(() => undefined);
  }
});
