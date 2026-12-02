import { expect, test, vi } from "vitest";
import {
  createBotsComputerActions,
  sameBotsComputerBinding,
  type BotsComputerClient,
  type BotsComputerTarget,
} from "./controller";
import { selectBotsDeviceBrowsers } from "./sources";

const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};
function fixture() {
  const target: BotsComputerTarget = {
    dotId: "specialist",
    binding: {
      serverId: "chosen-host",
      workspaceId: "chosen-workspace",
      source: { kind: "device-browser", browserId: "browser" },
    },
  };
  let current = structuredClone(target);
  let active = true;
  let online = true;
  const calls: string[] = [];
  const client: BotsComputerClient = {
    workspaces: vi.fn(async () => ({
      items: [
        { id: "chosen-workspace", name: "Selected workspace", projectName: "Selected project" },
      ],
      nextCursor: null,
    })),
    sources: vi.fn(async () => {
      calls.push("host-sources");
      return {
        items: [
          {
            source: { kind: "desktop" as const, screenId: "screen-2" },
            label: "Screen 2",
            available: true,
          },
        ],
        notes: [],
      };
    }),
    terminals: vi.fn(async () => [
      { id: "terminal", name: "Existing terminal", workspaceId: "chosen-workspace" },
    ]),
  };
  let liveClient: BotsComputerClient | null = client;
  const save = vi.fn(async () => {
    calls.push("saved");
  });
  const openSource = vi.fn(() => {
    calls.push("open");
  });
  const openWorkspace = vi.fn();
  const browsers = vi.fn(() => [
    {
      source: { kind: "device-browser" as const, browserId: "browser" },
      label: "This device",
      available: true,
    },
  ]);
  const actions = createBotsComputerActions({
    current: (value) =>
      active &&
      value.dotId === current.dotId &&
      sameBotsComputerBinding(value.binding, current.binding),
    client: (serverId) => (serverId === "chosen-host" ? liveClient : null),
    online: (serverId) => online && serverId === "chosen-host",
    save,
    browsers,
    openSource,
    openWorkspace,
  });
  return {
    target,
    client,
    calls,
    save,
    openSource,
    openWorkspace,
    browsers,
    actions,
    select: (value: BotsComputerTarget) => {
      current = structuredClone(value);
    },
    hide: () => {
      active = false;
    },
    disconnect: () => {
      online = false;
    },
    replace: () => {
      liveClient = { ...client };
    },
  };
}

test("lists only the built-in browser source and never asks the host for desktop or app sources", async () => {
  const f = fixture();
  const result = await f.actions.sources(f.target);
  expect(result.items).toEqual([
    {
      source: { kind: "device-browser", browserId: "browser" },
      label: "This device",
      available: true,
    },
  ]);
  expect(f.client.sources).not.toHaveBeenCalled();
});

test("persists first, then verifies the exact workspace and browser tab before invoking its existing viewer", async () => {
  const f = fixture();
  await f.actions.openSource(f.target);
  expect(f.calls).toEqual(["saved", "open"]);
  expect(f.client.workspaces).toHaveBeenCalledOnce();
  expect(f.client.sources).not.toHaveBeenCalled();
  expect(f.openSource).toHaveBeenCalledWith(f.target, {
    kind: "device-browser",
    browserId: "browser",
  });
});

test("a failed Bots checkpoint never opens a viewer or queries a replacement source", async () => {
  const f = fixture();
  f.save.mockRejectedValue(new Error("DOTS_SAVE_REQUIRED"));
  await expect(f.actions.openSource(f.target)).rejects.toThrow("DOTS_SAVE_REQUIRED");
  expect(f.client.workspaces).not.toHaveBeenCalled();
  expect(f.client.sources).not.toHaveBeenCalled();
  expect(f.openSource).not.toHaveBeenCalled();
});

test.each(["hidden", "disconnected", "client-replaced", "target-changed"] as const)(
  "late workspace responses cannot open after %s",
  async (change) => {
    const f = fixture();
    const gate = deferred();
    const entered = deferred();
    vi.mocked(f.client.workspaces).mockImplementation(async () => {
      entered.resolve();
      await gate.promise;
      return {
        items: [
          { id: "chosen-workspace", name: "Selected workspace", projectName: "Selected project" },
        ],
        nextCursor: null,
      };
    });
    const pending = f.actions.openSource(f.target);
    await entered.promise;
    if (change === "hidden") f.hide();
    if (change === "disconnected") f.disconnect();
    if (change === "client-replaced") f.replace();
    if (change === "target-changed")
      f.select({ ...f.target, binding: { ...f.target.binding, serverId: "other-host" } });
    gate.resolve();
    await expect(pending).rejects.toThrow(/SONG_COMPUTER_/);
    expect(f.openSource).not.toHaveBeenCalled();
  },
);

test("desktop, Quick Access and missing browser sources never fall back to another available source", async () => {
  const f = fixture();
  for (const source of [
    { kind: "desktop" as const, screenId: "screen-2" },
    { kind: "host-app" as const, sourceId: "saved_app" },
  ]) {
    const target = { ...f.target, binding: { ...f.target.binding, source } };
    f.select(target);
    await expect(f.actions.openSource(target)).rejects.toThrow("SONG_COMPUTER_SOURCE_UNAVAILABLE");
  }
  f.browsers.mockReturnValue([]);
  f.select(f.target);
  await expect(f.actions.openSource(f.target)).rejects.toThrow("SONG_COMPUTER_SOURCE_UNAVAILABLE");
  expect(f.openSource).not.toHaveBeenCalled();
  expect(f.client.sources).not.toHaveBeenCalled();
});

test("files require the explicitly saved workspace; no computer or chat-derived workspace is substituted", async () => {
  const f = fixture();
  const noWorkspace = { ...f.target, binding: { ...f.target.binding, workspaceId: null } };
  f.select(noWorkspace);
  await expect(f.actions.openFiles(noWorkspace)).rejects.toThrow(
    "SONG_COMPUTER_WORKSPACE_REQUIRED",
  );
  expect(f.openWorkspace).not.toHaveBeenCalled();
  f.select(f.target);
  vi.mocked(f.client.workspaces).mockResolvedValue({
    items: [{ id: "conversation-workspace", name: "Unrelated conversation", projectName: "Other" }],
    nextCursor: null,
  });
  await expect(f.actions.openFiles(f.target)).rejects.toThrow(
    "SONG_COMPUTER_WORKSPACE_UNAVAILABLE",
  );
  expect(f.openWorkspace).not.toHaveBeenCalled();
});

test("fresh active-directory paging resolves exact workspace identity before files navigation", async () => {
  const f = fixture();
  vi.mocked(f.client.workspaces).mockResolvedValueOnce({ items: [], nextCursor: "page-two" });
  await f.actions.openFiles(f.target);
  expect(f.client.workspaces).toHaveBeenNthCalledWith(2, "page-two");
  expect(f.openWorkspace).toHaveBeenCalledWith(f.target, { kind: "files" });
  expect(f.save).toHaveBeenCalledOnce();
});

test("terminal scope is checked on listing and refreshed again before exact existing terminal navigation", async () => {
  const f = fixture();
  await f.actions.listTerminals(f.target);
  expect(f.client.terminals).toHaveBeenCalledWith("chosen-workspace");
  vi.mocked(f.client.terminals).mockResolvedValueOnce([
    { id: "terminal", name: "Moved terminal", workspaceId: "other-workspace" },
  ]);
  await expect(f.actions.openTerminal(f.target, "terminal")).rejects.toThrow(
    "SONG_COMPUTER_TERMINAL_UNAVAILABLE",
  );
  expect(f.openWorkspace).not.toHaveBeenCalled();
  vi.mocked(f.client.terminals).mockResolvedValueOnce([
    { id: "terminal", name: "Old host response" },
  ]);
  await expect(f.actions.listTerminals(f.target)).rejects.toThrow(
    "SONG_COMPUTER_TERMINAL_SCOPE_UNAVAILABLE",
  );
  await f.actions.openTerminal(f.target, "terminal");
  expect(f.openWorkspace).toHaveBeenCalledWith(f.target, {
    kind: "terminal",
    terminalId: "terminal",
  });
});

test("device browsers belong to the exact workspace and exclude private, missing and unrelated records", () => {
  const records = {
    browser: { title: "Selected" },
    private: { title: "Private", profilePartition: "secret-session" },
    unrelated: { title: "Other workspace" },
  };
  const choices = selectBotsDeviceBrowsers(["browser", "private", "missing", "browser"], records);
  expect(choices).toEqual([
    {
      source: { kind: "device-browser", browserId: "browser" },
      label: "Amble browser on this device · Selected",
      available: true,
    },
  ]);
  expect(JSON.stringify(choices)).not.toContain("secret-session");
});

test("opening a saved device browser verifies workspace and current nonprivate tab membership", async () => {
  const f = fixture();
  await f.actions.openSource(f.target);
  expect(f.openSource).toHaveBeenCalledWith(f.target, f.target.binding.source);
  expect(f.client.sources).not.toHaveBeenCalled();
  f.browsers.mockReturnValue([]);
  await expect(f.actions.openSource(f.target)).rejects.toThrow("SONG_COMPUTER_SOURCE_UNAVAILABLE");
  expect(f.openSource).toHaveBeenCalledOnce();
});
