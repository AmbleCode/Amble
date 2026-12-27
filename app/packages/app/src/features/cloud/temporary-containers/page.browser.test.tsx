import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { TemporaryContainerStatus } from "@getpaseo/protocol/temporary-containers";

const fixture = vi.hoisted(() => {
  const client = {
    listTemporaryContainers: vi.fn(),
    createTemporaryContainer: vi.fn(),
    removeTemporaryContainer: vi.fn(),
    manageContainer: vi.fn(),
    useContainerTool: vi.fn(),
  };
  return {
    client,
    running: [] as TemporaryContainerStatus[],
    temporary: [] as TemporaryContainerStatus[],
    runtime: { available: true, runtime: "docker", version: "27.1.1" } as {
      available: boolean;
      runtime: string | null;
      version: string | null;
    },
    features: { temporaryContainers: true, containerInventory: true, containerManagement: true },
    connected: true,
    listTemporaryContainers: client.listTemporaryContainers,
    createTemporaryContainer: client.createTemporaryContainer,
    removeTemporaryContainer: client.removeTemporaryContainer,
    manageContainer: client.manageContainer,
    useContainerTool: client.useContainerTool,
    confirmDialog: vi.fn(),
  };
});

// A finger is the primary pointer, as on a phone, so controls take their touch size. Control
// sizes are read when modules load, so this has to run before the imports.
vi.hoisted(() => {
  const original = window.matchMedia.bind(window);
  window.matchMedia = (query) => {
    const list = original(query);
    if (query !== "(pointer: coarse)") return list;
    return new Proxy(list, {
      get: (target, key) => {
        if (key === "matches") return true;
        const value = Reflect.get(target, key);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  };
});
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => (fixture.connected ? fixture.client : null),
  useHostRuntimeIsConnected: () => fixture.connected,
}));

vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useHostFeature: (_serverId: string, feature: string) =>
    Boolean((fixture.features as Record<string, boolean>)[feature]),
}));

vi.mock("@/utils/confirm-dialog", () => ({
  confirmDialog: fixture.confirmDialog,
}));

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options ? `${key} ${Object.values(options).join(" ")}` : key,
  }),
}));

import { TemporaryContainersPage } from "./page";

const NARROW_COLUMN = { width: 320 };

const RUNNING: TemporaryContainerStatus = {
  id: "web1",
  name: "web",
  image: "nginx:latest",
  state: "running",
  status: "Up 5 minutes (healthy)",
  ports: "0.0.0.0:8080->80/tcp",
  createdAt: "2026-09-22T09:00:00.000Z",
  expiresAt: null,
};

const TEMPORARY: TemporaryContainerStatus = {
  id: "tmp1",
  name: "amble-tmp-abc123",
  image: "alpine:latest",
  state: "running",
  status: "Up 5 minutes",
  createdAt: "2026-09-22T09:00:00.000Z",
  expiresAt: "2099-09-22T11:00:00.000Z",
};

describe("TemporaryContainersPage", () => {
  beforeEach(() => {
    fixture.running = [RUNNING];
    fixture.temporary = [TEMPORARY];
    fixture.runtime = { available: true, runtime: "docker", version: "27.1.1" };
    fixture.features = {
      temporaryContainers: true,
      containerInventory: true,
      containerManagement: true,
    };
    fixture.connected = true;
    fixture.listTemporaryContainers.mockReset();
    fixture.createTemporaryContainer.mockReset();
    fixture.removeTemporaryContainer.mockReset();
    fixture.manageContainer.mockReset();
    fixture.useContainerTool.mockReset();
    fixture.confirmDialog.mockReset();
    fixture.listTemporaryContainers.mockImplementation(async (options?: { scope?: string }) => ({
      runtime: fixture.runtime,
      containers:
        options?.scope === "running" || options?.scope === "all"
          ? fixture.running
          : fixture.temporary,
    }));
    fixture.createTemporaryContainer.mockResolvedValue({ container: TEMPORARY });
    fixture.removeTemporaryContainer.mockResolvedValue({ containerId: "tmp1", removed: true });
    fixture.manageContainer.mockResolvedValue({
      containerId: "web1",
      action: "stop",
      succeeded: true,
    });
    fixture.useContainerTool.mockResolvedValue({
      containerId: "web1",
      operation: "logs",
      output: "server ready",
      truncated: false,
    });
  });

  afterEach(cleanup);

  function renderPage() {
    const view = render(<TemporaryContainersPage serverId="host-1" />);
    expect(view.getByTestId("containers-page")).toBeTruthy();
    return view;
  }

  test("lists the computer's running containers from the read-only scope", async () => {
    const view = renderPage();

    await waitFor(() => expect(view.getByText("web")).toBeTruthy());
    expect(fixture.listTemporaryContainers).toHaveBeenCalledWith({ scope: "all" });
    expect(view.getByText("nginx:latest")).toBeTruthy();
    expect(view.getByText("0.0.0.0:8080->80/tcp")).toBeTruthy();
    // Health is shown because the runtime's own status text reports it.
    expect(view.getByText("settings.containers.health.healthy")).toBeTruthy();
    // Running state is its own badge, not the health one.
    expect(view.getByText("settings.containers.state.running")).toBeTruthy();
  });

  test("separates the Amble temporary set from the running list", async () => {
    const view = renderPage();

    await waitFor(() => expect(view.getByTestId("containers-tabs")).toBeTruthy());
    await waitFor(() =>
      expect(view.getByTestId("containers-tabs").textContent).toContain(
        "settings.containers.tabs.temporary (1)",
      ),
    );
    expect(view.getByTestId("containers-tabs").textContent).toContain(
      "settings.containers.tabs.running (1)",
    );
    expect(view.queryByText("amble-tmp-abc123")).toBeNull();

    await page.getByTestId("containers-tab-temporary").click();

    await waitFor(() => expect(view.getByText("amble-tmp-abc123")).toBeTruthy());
    expect(view.getByTestId("containers-create-panel")).toBeTruthy();
    // The temporary row marks its remaining lifetime instead of a fixed expiry date.
    expect(view.getByTestId("containers-list-temporary").textContent).toContain(
      "settings.containers.remaining.expiresIn",
    );
  });

  test("offers lifecycle controls for every container on a management host", async () => {
    const view = renderPage();
    await waitFor(() => expect(view.getByTestId("container-actions-web1")).toBeTruthy());

    await page.getByTestId("container-actions-web1").click();
    await page.getByText("settings.containers.manage.stop").click();

    await waitFor(() =>
      expect(fixture.manageContainer).toHaveBeenCalledWith({ containerId: "web1", action: "stop" }),
    );
  });

  test("opens developer tools and loads bounded container logs", async () => {
    const view = renderPage();
    await waitFor(() => expect(view.getByTestId("container-actions-web1")).toBeTruthy());

    await page.getByTestId("container-actions-web1").click();
    await page.getByText("settings.containers.tools.logs").click();

    await waitFor(() => expect(view.getByTestId("container-tools-sheet")).toBeTruthy());
    await waitFor(() =>
      expect(view.getByTestId("container-tool-output").textContent).toBe("server ready"),
    );
    expect(fixture.useContainerTool).toHaveBeenCalledWith({
      containerId: "web1",
      operation: "logs",
      tail: 200,
    });
  });

  test("creates with the prefilled image and the selected lifetime", async () => {
    const view = renderPage();
    await waitFor(() => expect(view.getByTestId("containers-tabs")).toBeTruthy());

    await page.getByTestId("containers-tab-temporary").click();
    await waitFor(() => expect(view.getByTestId("temporary-containers-create")).toBeTruthy());
    await page.getByTestId("temporary-containers-create").click();

    await waitFor(() =>
      expect(fixture.createTemporaryContainer).toHaveBeenCalledWith({
        image: "alpine:latest",
        ttlMinutes: 60,
      }),
    );
  });

  test("removes only after the confirmation is accepted", async () => {
    const view = renderPage();
    await waitFor(() => expect(view.getByTestId("containers-tabs")).toBeTruthy());
    await page.getByTestId("containers-tab-temporary").click();
    await waitFor(() => expect(view.getByTestId("container-actions-tmp1")).toBeTruthy());

    fixture.confirmDialog.mockResolvedValue(false);
    await page.getByTestId("container-actions-tmp1").click();
    await page.getByTestId("container-remove-tmp1").click();
    await waitFor(() => expect(fixture.confirmDialog).toHaveBeenCalledTimes(1));
    expect(fixture.confirmDialog).toHaveBeenCalledWith(
      expect.objectContaining({
        destructive: true,
        message: expect.stringContaining("amble-tmp-abc123"),
      }),
    );
    expect(fixture.removeTemporaryContainer).not.toHaveBeenCalled();

    fixture.confirmDialog.mockResolvedValue(true);
    await page.getByTestId("container-actions-tmp1").click();
    await page.getByTestId("container-remove-tmp1").click();
    await waitFor(() =>
      expect(fixture.removeTemporaryContainer).toHaveBeenCalledWith({ containerId: "tmp1" }),
    );
  });

  test("names the disconnected computer instead of showing an empty list", async () => {
    fixture.connected = false;
    const view = renderPage();

    await waitFor(() => expect(view.getByTestId("container-inventory-offline")).toBeTruthy());
    expect(view.getByTestId("containers-runtime-bar").textContent).toContain(
      "common.connectionStatus.offline",
    );
    expect(view.queryByTestId("container-inventory-empty")).toBeNull();

    await page.getByTestId("containers-tab-temporary").click();
    await waitFor(() => expect(view.getByTestId("temporary-containers-offline")).toBeTruthy());
    // Creation is not offered while the computer is unreachable.
    expect(view.getByTestId("containers-create-offline")).toBeTruthy();
    expect(view.queryByTestId("temporary-containers-create")).toBeNull();
  });

  test("shows the unavailable runtime instead of an empty list", async () => {
    fixture.runtime = { available: false, runtime: null, version: null };
    const view = renderPage();

    await waitFor(() => expect(view.getByTestId("container-inventory-unavailable")).toBeTruthy());
    expect(view.queryByTestId("container-inventory-empty")).toBeNull();
    expect(view.getByText("settings.containers.runtime.unavailableMessage")).toBeTruthy();
    expect(view.getByText(/CONTAINER_RUNTIME_UNAVAILABLE/)).toBeTruthy();
    expect(view.queryByTestId("temporary-containers-create")).toBeNull();
    fireEvent.click(view.getByTestId("containers-form-disclosure"));
    expect(view.getByTestId("temporary-containers-create").getAttribute("aria-disabled")).toBe(
      "true",
    );
  });

  test("keeps both runtime actions inside the card on a 320 wide column", async () => {
    fixture.runtime = { available: false, runtime: null, version: null };
    const view = render(
      <div style={NARROW_COLUMN}>
        <TemporaryContainersPage serverId="host-1" />
      </div>,
    );

    await waitFor(() => expect(view.getByTestId("containers-runtime-actions")).toBeTruthy());
    const card = view.getByTestId("containers-runtime-bar").getBoundingClientRect();
    for (const id of ["containers-check-again", "containers-setup-docker"]) {
      const action = view.getByTestId(id).getBoundingClientRect();
      expect(action.left).toBeGreaterThanOrEqual(card.left);
      expect(action.right).toBeLessThanOrEqual(card.right + 0.5);
      expect(action.height).toBeGreaterThanOrEqual(44);
    }
    expect(view.getByText("settings.containers.runtime.checkAgain")).toBeTruthy();
    expect(view.getByText("settings.containers.runtime.setupDocker")).toBeTruthy();
  });

  test("reports a denied read as denied, not as an empty list", async () => {
    fixture.listTemporaryContainers.mockImplementation(async (options?: { scope?: string }) => {
      if (options?.scope === "running" || options?.scope === "all") {
        throw Object.assign(new Error("denied"), { code: "TEMPORARY_CONTAINERS_DENIED" });
      }
      return { runtime: fixture.runtime, containers: fixture.temporary };
    });
    const view = renderPage();

    await waitFor(() => expect(view.getByTestId("container-inventory-denied")).toBeTruthy());
    expect(view.queryByTestId("container-inventory-empty")).toBeNull();
  });

  test("hides the running scope when the host does not advertise it", async () => {
    fixture.features = {
      temporaryContainers: true,
      containerInventory: false,
      containerManagement: false,
    };
    const view = renderPage();

    await waitFor(() => expect(view.getByText("amble-tmp-abc123")).toBeTruthy());
    expect(view.queryByTestId("containers-tabs")).toBeNull();
    expect(view.queryByText("web")).toBeNull();
    expect(view.getByTestId("containers-create-panel")).toBeTruthy();
  });

  test("filters the active list without leaving the tab", async () => {
    fixture.running = [RUNNING, { ...RUNNING, id: "db1", name: "postgres", image: "postgres:16" }];
    const view = renderPage();
    await waitFor(() => expect(view.getByText("postgres")).toBeTruthy());

    const search = view.getByTestId("containers-search");
    fireEvent.change(search, { target: { value: "postgres" } });

    await waitFor(() => expect(view.queryByText("web")).toBeNull());
    expect(view.getByText("postgres")).toBeTruthy();
  });
});
