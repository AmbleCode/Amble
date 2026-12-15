import { expect, it, vi } from "vitest";
import { PaseoBrowserWebviewRegistry } from "../browser-webviews/registry.js";
import { createBrowserProfileGuestSwitches } from "./guest-switch.js";

const token = "123e4567-e89b-42d3-a456-426614174111";
const prepare = {
  action: "prepare" as const,
  token,
  browserId: "browser",
  serverId: "server",
  workspaceId: "workspace",
  webContentsId: 202,
  previousWebContentsId: 101,
};
function fixture() {
  const registry = new PaseoBrowserWebviewRegistry();
  registry.registerWebContents({ webContentsId: 101, browserId: "browser", hostWebContentsId: 1 });
  registry.registerWorkspace({
    browserId: "browser",
    serverId: "server",
    workspaceId: "workspace",
  });
  registry.setWorkspaceActiveBrowser({
    browserId: "browser",
    serverId: "server",
    workspaceId: "workspace",
    hostWebContentsId: 1,
  });
  let rejectRestore = false,
    rejectAfterCommit = false;
  const validate = vi.fn((_event: { id: number }, input: { webContentsId: number }) => {
    if (input.webContentsId === 101 && rejectRestore) throw new Error("restore unavailable");
  });
  const switches = createBrowserProfileGuestSwitches({
    registry,
    requireCaller: (event: { id: number }) => event,
    validateOrdinaryGuest: validate,
    registerOrdinaryGuest: (event, input) => {
      registry.registerWebContents({ ...input, hostWebContentsId: event.id });
      registry.registerWorkspace(input);
      if (input.webContentsId === 202 && rejectAfterCommit)
        throw new Error("post-commit native hook failed");
    },
  });
  return {
    registry,
    switches,
    validate,
    current: () => registry.getWebContentsIdForBrowserInHostWindow(1, "browser"),
    rejectRestore: (value: boolean) => {
      rejectRestore = value;
    },
    rejectAfterCommit: () => {
      rejectAfterCommit = true;
    },
  };
}
it("retains canonical automation mapping until commit, and cancels back to the old active guest", () => {
  const f = fixture();
  f.switches.handle({ id: 1 }, prepare);
  expect(f.current()).toBe(101);
  expect(f.registry.getBrowserIdForWebContents(202)).toBeNull();
  f.switches.handle({ id: 1 }, { action: "commit", token });
  expect(f.current()).toBe(202);
  f.switches.handle({ id: 1 }, { action: "cancel", token });
  expect(f.current()).toBe(101);
  expect(
    f.registry.getActiveBrowserIdForWorkspaceInHostWindow(1, {
      serverId: "server",
      workspaceId: "workspace",
    }),
  ).toBe("browser");
});
it("a timeout cancellation wins over delayed prepare/commit and cannot replace another host's guest", () => {
  const f = fixture();
  f.switches.handle({ id: 1 }, { action: "cancel", token });
  expect(() => f.switches.handle({ id: 1 }, prepare)).toThrow();
  expect(() => f.switches.handle({ id: 1 }, { action: "commit", token })).toThrow();
  expect(f.current()).toBe(101);
  const second = fixture();
  second.switches.handle({ id: 1 }, prepare);
  expect(() => second.switches.handle({ id: 2 }, { action: "commit", token })).toThrow();
  expect(() => second.switches.handle({ id: 2 }, { action: "cancel", token })).toThrow();
  expect(second.current()).toBe(101);
});
it("rejects stale canonical mapping without overwriting the newer guest", () => {
  const f = fixture();
  f.switches.handle({ id: 1 }, prepare);
  f.registry.registerWebContents({
    browserId: "browser",
    hostWebContentsId: 1,
    webContentsId: 303,
  });
  expect(() => f.switches.handle({ id: 1 }, { action: "commit", token })).toThrow();
  expect(f.current()).toBe(303);
});
it("reports rollback failure and retains its token so restoration can be retried", () => {
  const f = fixture();
  f.switches.handle({ id: 1 }, prepare);
  f.switches.handle({ id: 1 }, { action: "commit", token });
  f.rejectRestore(true);
  expect(() => f.switches.handle({ id: 1 }, { action: "cancel", token })).toThrow(
    "restore unavailable",
  );
  expect(f.current()).toBe(202);
  f.rejectRestore(false);
  f.switches.handle({ id: 1 }, { action: "cancel", token });
  expect(f.current()).toBe(101);
});
it("restores canonical state even when native registration threw after publishing it", () => {
  const f = fixture();
  f.switches.handle({ id: 1 }, prepare);
  f.rejectAfterCommit();
  expect(() => f.switches.handle({ id: 1 }, { action: "commit", token })).toThrow("post-commit");
  expect(f.current()).toBe(202);
  f.switches.handle({ id: 1 }, { action: "cancel", token });
  expect(f.current()).toBe(101);
});
it("closed browser/window and disposed runtime tokens cannot commit", () => {
  const f = fixture();
  f.switches.handle({ id: 1 }, prepare);
  f.switches.forgetBrowser(1, "browser");
  expect(() => f.switches.handle({ id: 1 }, { action: "commit", token })).toThrow();
  expect(f.current()).toBe(101);
  f.switches.dispose();
  expect(() => f.switches.handle({ id: 1 }, prepare)).toThrow();
});
