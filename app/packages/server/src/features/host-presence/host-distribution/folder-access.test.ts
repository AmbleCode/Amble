import { describe, expect, it, vi } from "vitest";
import { HostFolderAccess, parseFolderBookmarks, createHostFolderAccess } from "./folder-access.js";

describe("per-process folder access", () => {
  it("ordinary hosts have a disposable no-op owner without loading native code", () => {
    const owner = createHostFolderAccess(
      { edition: "direct", resourcesPath: null },
      "not-a-real-home",
    );
    expect(() => {
      owner.refresh();
      owner.close();
    }).not.toThrow();
  });
  it("acquires once, replaces and retires scopes, and releases on close", () => {
    let content = JSON.stringify({
      schemaVersion: 1,
      folders: [{ path: "/project", bookmark: "YWJj" }],
    });
    const native = { acquire: vi.fn(() => ({ path: "/project", handle: {} })), release: vi.fn() };
    const owner = new HostFolderAccess({ read: () => content, native });
    owner.refresh();
    owner.refresh();
    expect(native.acquire).toHaveBeenCalledTimes(1);
    content = JSON.stringify({
      schemaVersion: 1,
      folders: [{ path: "/project", bookmark: "ZGVm" }],
    });
    owner.refresh();
    expect(native.acquire).toHaveBeenCalledTimes(2);
    expect(native.release).toHaveBeenCalledTimes(1);
    content = '{"schemaVersion":1,"folders":[]}';
    owner.refresh();
    owner.close();
    owner.close();
    expect(native.release).toHaveBeenCalledTimes(2);
    expect(() => owner.refresh()).toThrow("CLOSED");
  });
  it("does not retain a withdrawn scope if its replacement is denied", () => {
    let bookmark = "YWJj";
    const native = { acquire: vi.fn(() => ({ path: "/project", handle: {} })), release: vi.fn() };
    const owner = new HostFolderAccess({
      read: () => JSON.stringify({ schemaVersion: 1, folders: [{ path: "/project", bookmark }] }),
      native,
    });
    owner.refresh();
    bookmark = "ZGVm";
    native.acquire.mockImplementation(() => {
      throw new Error("denied");
    });
    owner.refresh();
    expect(owner.unavailableCount).toBe(1);
    expect(native.release).toHaveBeenCalledTimes(1);
  });
  it("requires reselection for a moved folder and releases its temporary scope", () => {
    const release = vi.fn();
    const owner = new HostFolderAccess({
      read: () =>
        JSON.stringify({ schemaVersion: 1, folders: [{ path: "/old", bookmark: "YWJj" }] }),
      native: { acquire: () => ({ path: "/new", handle: {} }), release },
    });
    owner.refresh();
    expect(owner.unavailableCount).toBe(1);
    expect(release).toHaveBeenCalledTimes(1);
  });
  it("refuses invalid bookmark catalogs rather than accepting stored paths as grants", () => {
    for (const folders of [
      [{ path: "/project", bookmark: "" }],
      [{ path: "../../other", bookmark: "YWJj" }],
      [
        { path: "/project", bookmark: "YWJj" },
        { path: "/project", bookmark: "YWJj" },
      ],
    ])
      expect(() => parseFolderBookmarks({ schemaVersion: 1, folders })).toThrow("INVALID");
  });

  it("retires scopes if the catalog becomes unreadable without disabling unrelated host requests", () => {
    let readable = true;
    const native = { acquire: vi.fn(() => ({ path: "/project", handle: {} })), release: vi.fn() };
    const owner = new HostFolderAccess({
      native,
      read: () => {
        if (!readable) throw new Error("unavailable");
        return JSON.stringify({
          schemaVersion: 1,
          folders: [{ path: "/project", bookmark: "YWJj" }],
        });
      },
    });
    owner.refresh();
    readable = false;
    owner.refresh();
    expect(native.release).toHaveBeenCalledTimes(1);
    expect(owner.unavailableCount).toBe(1);
  });
});
