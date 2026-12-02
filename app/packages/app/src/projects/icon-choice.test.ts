import { describe, expect, test, vi } from "vitest";
import { Buffer } from "buffer";
import { LocalProjectIconStore, localIconKey } from "./local-icon-store";
import { readIconUpload, saveLocalIconChoice } from "./icon-choice";

const icon = { mimeType: "image/png" as const, data: "iVBORw0KGgo=" };
function storage() {
  const values = new Map<string, string>();
  return {
    getItem: vi.fn(async (key: string) => values.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      values.set(key, value);
    }),
  };
}

describe("personal project icons", () => {
  test("persists each host/project independently and resets without changing another computer", async () => {
    const disk = storage();
    const store = new LocalProjectIconStore(disk);
    await Promise.all([store.set("host-a", "project", icon), store.set("host-b", "project", icon)]);
    const restored = new LocalProjectIconStore(disk);
    await restored.load();
    expect(restored.getSnapshot()).toEqual({
      [localIconKey("host-a", "project")]: icon,
      [localIconKey("host-b", "project")]: icon,
    });
    await restored.set("host-a", "project", null);
    expect(restored.getSnapshot()).toEqual({ [localIconKey("host-b", "project")]: icon });
    const otherComputer = new LocalProjectIconStore(storage());
    await otherComputer.load();
    expect(otherComputer.getSnapshot()).toEqual({});
  });

  test("failed storage keeps the current icon and permits retry", async () => {
    const disk = storage();
    const store = new LocalProjectIconStore(disk);
    await store.set("host", "project", icon);
    disk.setItem.mockRejectedValueOnce(new Error("disk full"));
    await expect(store.set("host", "project", null)).rejects.toThrow("disk full");
    expect(store.getSnapshot()[localIconKey("host", "project")]).toEqual(icon);
    await store.set("host", "project", null);
    expect(store.getSnapshot()).toEqual({});
  });

  test("remote project choices never call the host setter", async () => {
    const client = { setProjectIcon: vi.fn() };
    const store = new LocalProjectIconStore(storage());
    await saveLocalIconChoice({
      serverId: "remote",
      projectId: "project",
      localServerId: "this-computer",
      icon,
      client,
      store,
    });
    expect(client.setProjectIcon).not.toHaveBeenCalled();
    expect(store.getSnapshot()[localIconKey("remote", "project")]).toEqual(icon);
  });

  test("host computer choices use its existing icon authority and remove any local mask", async () => {
    const client = { setProjectIcon: vi.fn(async () => {}) };
    const store = new LocalProjectIconStore(storage());
    await store.set("host", "project", icon);
    const input = {
      serverId: "host",
      projectId: "project",
      localServerId: "host",
      icon,
      client,
      store,
    };
    await saveLocalIconChoice(input);
    expect(client.setProjectIcon).toHaveBeenCalledWith("project", {
      type: "upload",
      data: icon.data,
    });
    expect(store.getSnapshot()).toEqual({});
    await saveLocalIconChoice({ ...input, icon: null });
    expect(client.setProjectIcon).toHaveBeenLastCalledWith("project", { type: "automatic" });
  });

  test("failed host saves do not discard an existing override", async () => {
    const store = new LocalProjectIconStore(storage());
    await store.set("host", "project", icon);
    const client = {
      setProjectIcon: vi.fn(async () => {
        throw new Error("disconnected");
      }),
    };
    await expect(
      saveLocalIconChoice({
        serverId: "host",
        projectId: "project",
        localServerId: "host",
        icon: null,
        client,
        store,
      }),
    ).rejects.toThrow("disconnected");
    expect(store.getSnapshot()[localIconKey("host", "project")]).toEqual(icon);
  });

  test("uploads use bytes, reject active formats and preserve the existing size limit", () => {
    expect(readIconUpload(Buffer.from(icon.data, "base64"))).toEqual(icon);
    expect(() => readIconUpload(Buffer.from('<svg onload="alert(1)"/>'))).toThrow(
      "PROJECT_ICON_FORMAT",
    );
    expect(() => readIconUpload(new Uint8Array(512 * 1024 + 1))).toThrow("PROJECT_ICON_SIZE");
    expect(() => readIconUpload(new Uint8Array())).toThrow("PROJECT_ICON_SIZE");
  });
});
