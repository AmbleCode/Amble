import { expect, it, vi } from "vitest";
import { createStudioDesktopScopeAdapter } from "../../../app/src/features/app-development/vscode-studio/capabilities/desktop-contract";
const createStudioDesktopCapabilityAdapter = (
  deps: Parameters<typeof createStudioDesktopScopeAdapter>[0],
) => createStudioDesktopScopeAdapter(deps);

it("composes the existing desktop screen and preserves source and panel lifecycles", () => {
  const adapter = createStudioDesktopCapabilityAdapter({
    selectedServerId: () => "host",
    getClient: () => null,
    render: (props: { serverId: string }) => ({ type: "existing-screen", props }),
  });
  const props = { serverId: "host", embedded: true, panelInstanceId: "panel" };
  const element = adapter.render(props);
  expect(element).toEqual({ type: "existing-screen", props });
});
it("refuses another host without creating a viewer or reading its client", () => {
  const getClient = vi.fn();
  const adapter = createStudioDesktopCapabilityAdapter({
    selectedServerId: () => "host",
    getClient,
    render: vi.fn(),
  });
  expect(() => adapter.render({ serverId: "other" })).toThrow("STREAM_ACCESS_DENIED");
  expect(() => adapter.getAvailability("other")).toThrow("STREAM_ACCESS_DENIED");
  expect(getClient).not.toHaveBeenCalled();
});
it("uses actual connected/capability state instead of asserting a native engine exists", () => {
  const client = {
    isConnected: true,
    getLastServerInfoMessage: () => ({ features: { streamWholeDesktop: true } }),
  };
  const adapter = createStudioDesktopCapabilityAdapter({
    selectedServerId: () => "host",
    getClient: () => client,
    render: vi.fn(),
  });
  expect(adapter.getAvailability("host")).toEqual({ connected: true, supported: true });
  client.isConnected = false;
  expect(adapter.getAvailability("host")).toEqual({ connected: false, supported: true });
});
