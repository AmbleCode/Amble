import { describe, expect, test } from "vitest";
import { readGraphicsCards } from "./graphics.js";
import { fitGraphicsMemory } from "./recommendation.js";

const GIB = 1024 ** 3;

function linux(files: Record<string, string>, cards: string[], smi?: string) {
  return readGraphicsCards({
    platform: "linux",
    run: async () => {
      if (smi === undefined) throw new Error("ENOENT");
      return smi;
    },
    listDirectory: async () => cards,
    readText: async (path) => {
      const value = files[path.replace("/sys/class/drm/", "")];
      if (value === undefined) throw new Error("ENOENT");
      return value;
    },
  });
}

describe("readGraphicsCards", () => {
  test("reads the Windows 64-bit memory size and leaves a missing one unknown", async () => {
    const cards = await readGraphicsCards({
      platform: "win32",
      run: async () =>
        JSON.stringify([
          { name: "AMD Radeon RX 7900 GRE", id: "PCI\\VEN_1002&DEV_744C", bytes: 17163091968 },
          { name: "Intel(R) UHD Graphics", id: "PCI\\VEN_8086&DEV_4680", bytes: null },
        ]),
    });
    expect(cards).toEqual([
      { name: "AMD Radeon RX 7900 GRE", vendor: "AMD", memoryBytes: 17163091968 },
      { name: "Intel(R) UHD Graphics", vendor: "Intel" },
    ]);
  });

  test("reads NVIDIA from nvidia-smi and AMD and Intel from sysfs", async () => {
    const cards = await linux(
      {
        "card0/device/vendor": "0x10de\n",
        "card1/device/vendor": "0x1002\n",
        "card1/device/mem_info_vram_total": `${8 * GIB}\n`,
        "card2/device/vendor": "0x8086\n",
      },
      ["card0", "card0-DP-1", "card1", "card2", "renderD128"],
      "NVIDIA GeForce RTX 4090, 24564\n",
    );
    expect(cards).toEqual([
      { name: "NVIDIA GeForce RTX 4090", vendor: "NVIDIA", memoryBytes: 24564 * 1024 * 1024 },
      { name: "AMD graphics", vendor: "AMD", memoryBytes: 8 * GIB },
      { name: "Intel graphics", vendor: "Intel" },
    ]);
  });

  test("keeps an NVIDIA card with unknown memory when nvidia-smi is missing", async () => {
    const cards = await linux({ "card0/device/vendor": "0x10de" }, ["card0"]);
    expect(cards).toEqual([{ name: "NVIDIA graphics", vendor: "NVIDIA" }]);
  });

  test("ignores an unreadable nvidia-smi value", async () => {
    const cards = await linux({}, [], "Some card, [N/A]\n");
    expect(cards).toEqual([{ name: "Some card", vendor: "NVIDIA" }]);
  });

  test("never rejects and never invents a card", async () => {
    const failing = async (): Promise<string> => {
      throw new Error("denied");
    };
    await expect(readGraphicsCards({ platform: "win32", run: failing })).resolves.toEqual([]);
    await expect(readGraphicsCards({ platform: "darwin", run: failing })).resolves.toEqual([]);
  });
});

describe("fitGraphicsMemory", () => {
  test("uses the largest card and does not add cards together", () => {
    const result = fitGraphicsMemory([
      { name: "a", memoryBytes: 12 * GIB },
      { name: "b", memoryBytes: 12 * GIB },
    ]);
    expect(result.memoryBytes).toBe(12 * GIB);
    expect(result.fits.find((fit) => fit.id === "granite-4.2-30b-q2")?.fits).toBe(false);
  });

  test("reports unknown with no fit verdicts", () => {
    expect(fitGraphicsMemory([{ name: "Intel graphics" }])).toEqual({
      gpus: [{ name: "Intel graphics" }],
      fits: [],
    });
  });
});
