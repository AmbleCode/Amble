import { afterEach, describe, expect, it, vi } from "vitest";
import { getRegistryPlugin, listRegistryPlugins, resolveRegistryPlugin } from "./registry.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("plugin registry without a configured registry", () => {
  it("lists only Amble's own plugins and contacts no registry", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const index = await listRegistryPlugins({});
    expect(fetchMock).not.toHaveBeenCalled();
    expect(index.plugins.length).toBeGreaterThan(0);
    for (const plugin of index.plugins) expect(plugin.id.startsWith("amble/")).toBe(true);
    expect(JSON.stringify(index)).not.toMatch(/paseo/iu);
  });

  it("treats a blank registry like none", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await listRegistryPlugins({ defaultUrl: "  " });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not look an unlisted plugin up anywhere", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(getRegistryPlugin("someone/else", {})).rejects.toThrow("not listed");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("plugin registry the person configured", () => {
  it("asks that registry only, and keeps Amble's list when it is unreachable", async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error("offline");
    });
    vi.stubGlobal("fetch", fetchMock);
    const index = await listRegistryPlugins({ defaultUrl: "https://registry.example/base/" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toBe(
      "https://registry.example/base/index.json",
    );
    expect(index.plugins.length).toBeGreaterThan(0);
  });
});

describe("update checks for plugins saved with Paseo's registry", () => {
  it("make no request, including for a saved registry address", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    for (const url of [
      "https://plugins.paseo.sh",
      "https://plugins.paseo.sh/",
      "https://x.paseo.sh/r",
    ]) {
      await expect(
        resolveRegistryPlugin({ url, id: "acme/tool" } as never, {}, false),
      ).rejects.toThrow("no longer contacts");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("still ask a registry the person set, even if it is that address", async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error("offline");
    });
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      resolveRegistryPlugin(
        { url: "https://registry.example", id: "acme/tool" } as never,
        {},
        false,
      ),
    ).rejects.toThrow("Could not reach");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
