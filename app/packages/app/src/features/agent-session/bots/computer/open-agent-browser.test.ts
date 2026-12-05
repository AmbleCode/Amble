import { expect, test, vi } from "vitest";
import {
  findAgentBrowser,
  openAgentBrowser,
  type OpenAgentBrowserPorts,
} from "./open-agent-browser";

const device = { kind: "device-browser" as const, browserId: "b1" };

function ports(overrides: Partial<OpenAgentBrowserPorts> = {}) {
  const base = {
    savedBinding: () => null,
    runningServerId: () => "host",
    chatWorkspaceId: () => "ws1",
    browsers: () => [{ source: device, label: "Amble browser", available: true }],
    saveBinding: vi.fn(),
    showBrowser: vi.fn(),
  } satisfies OpenAgentBrowserPorts;
  return { ...base, ...overrides };
}

test("a saved browser is shown without any lookup or settings page", () => {
  const p = ports({
    savedBinding: () => ({ serverId: "host", workspaceId: "ws1", source: device }),
  });
  openAgentBrowser("bot", p);
  expect(p.showBrowser).toHaveBeenCalledOnce();
  expect(p.saveBinding).not.toHaveBeenCalled();
});

test("with no saved browser, the one open in the bot's workspace is chosen, remembered and shown", () => {
  const p = ports();
  openAgentBrowser("bot", p);
  expect(p.saveBinding).toHaveBeenCalledWith({
    serverId: "host",
    workspaceId: "ws1",
    source: device,
  });
  expect(p.showBrowser).toHaveBeenCalledOnce();
});

test("an Amble browser on this device is preferred over the host's headless one", () => {
  const host = { kind: "host-browser" as const };
  const p = ports({
    browsers: () => [
      { source: host, label: "host", available: true },
      { source: device, label: "device", available: true },
    ],
  });
  openAgentBrowser("bot", p);
  expect(p.saveBinding).toHaveBeenCalledWith(expect.objectContaining({ source: device }));
});

test("with no browser and no terminal nothing opens and the settings page is never used", () => {
  const p = ports({ browsers: () => [] });
  expect(openAgentBrowser("bot", p)).toBe(false);
  expect(p.showBrowser).not.toHaveBeenCalled();
  expect(p.saveBinding).not.toHaveBeenCalled();
});

test("with no browser but a terminal the pane opens without saving a browser", () => {
  const p = ports({ browsers: () => [] });
  expect(openAgentBrowser("bot", p, true)).toBe(true);
  expect(p.showBrowser).toHaveBeenCalledOnce();
  expect(p.saveBinding).not.toHaveBeenCalled();
});

test("with no workspace to look in there is no browser", () => {
  const p = ports({ chatWorkspaceId: () => null });
  expect(findAgentBrowser("bot", p)).toBeNull();
  expect(openAgentBrowser("bot", p)).toBe(false);
});
