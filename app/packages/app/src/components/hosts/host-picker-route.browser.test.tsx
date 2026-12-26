import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { defaultHostAppearance } from "@/hosts/appearance";
import { HostPickerOption } from "./host-picker";

const fixture = vi.hoisted(() => ({
  route: { type: "directTcp", endpoint: "192.168.1.20:6792", display: "192.168.1.20:6792" },
  status: "online",
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeSnapshot: () => ({
    activeConnection: fixture.route,
    connectionStatus: fixture.status,
  }),
  useHostRuntimeConnectionStatus: () => fixture.status,
  useHosts: () => [],
  getHostRuntimeStore: () => ({}),
}));
vi.mock("@/hooks/use-is-local-daemon", () => ({ useLocalDaemonServerId: () => null }));
vi.mock("@/components/ui/combobox", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/ui/combobox")>()),
  Combobox: () => null,
  ComboboxItem: ({ label, description }: { label: string; description?: string }) => (
    <button type="button">
      {label}
      <span>{description}</span>
    </button>
  ),
}));

test("picker changes between LAN and encrypted relay as the reported transport changes", async () => {
  const onPress = vi.fn();
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const render = () =>
    act(() =>
      root.render(
        <HostPickerOption
          serverId="saved-relay-host"
          label="Office host"
          appearance={defaultHostAppearance()}
          showActiveConnection
          active
          onPress={onPress}
        />,
      ),
    );
  try {
    render();
    await expect.element(page.getByText("Connected · 192.168.1.20:6792")).toBeVisible();
    expect(container.textContent).not.toContain("Encrypted relay");
    fixture.route = { type: "relay", endpoint: "relay.example.test:443", display: "relay" };
    render();
    await expect.element(page.getByText("Connected · Encrypted relay")).toBeVisible();
    expect(container.textContent).not.toContain("192.168.1.20");
    expect(container.textContent).not.toContain("relay.example.test");
    fixture.status = "connecting";
    render();
    await expect.element(page.getByText("Connecting")).toBeVisible();
    expect(container.textContent).not.toContain("Encrypted relay");
    fixture.status = "offline";
    render();
    // The trailing latency slot names the offline state; the route line steps aside.
    await expect.element(page.getByText("Offline")).toBeVisible();
    expect(page.getByText("Offline").elements()).toHaveLength(1);
    expect(container.textContent).toContain("Office host");
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});
