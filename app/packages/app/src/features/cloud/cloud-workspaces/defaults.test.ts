import { describe, expect, it } from "vitest";
import { catalogFixture } from "./testing/fixtures";
import { defaultCloudCreate, DEFAULT_CLOUD_STORAGE_GIB } from "./defaults";

describe("default cloud computer", () => {
  it("picks the cheapest priced size with the plan's reference memory", () => {
    const candidate = defaultCloudCreate({
      ...catalogFixture,
      sizes: [
        { id: "tiny", label: "Tiny", cpus: 1, memoryMiB: 2048, computeHourlyCents: 2 },
        { id: "large", label: "Large", cpus: 4, memoryMiB: 8192, computeHourlyCents: 8 },
        { id: "reference", label: "Reference", cpus: 2, memoryMiB: 4096, computeHourlyCents: 4 },
      ],
    });
    expect(candidate?.draft.size?.id).toBe("reference");
    expect(candidate?.draft.region?.id).toBe("test-region");
  });

  it("falls back to the cheapest priced size when none reaches the reference memory", () => {
    const candidate = defaultCloudCreate({
      ...catalogFixture,
      sizes: [
        { id: "small", label: "Small", cpus: 1, memoryMiB: 2048, computeHourlyCents: 6 },
        { id: "smaller", label: "Smaller", cpus: 1, memoryMiB: 1024, computeHourlyCents: 3 },
      ],
    });
    expect(candidate?.draft.size?.id).toBe("smaller");
  });

  it("clamps storage to the provider range without hiding its real minimum", () => {
    const high = defaultCloudCreate({ ...catalogFixture, minStorageGiB: 20, maxStorageGiB: 100 });
    expect(high?.draft.storageGiB).toBe("20");
    const low = defaultCloudCreate({ ...catalogFixture, maxStorageGiB: 6 });
    expect(low?.draft.storageGiB).toBe("6");
    expect(defaultCloudCreate({ ...catalogFixture, maxStorageGiB: 0 })).toBeNull();
  });

  it("never guesses a computer when the catalog has no priced size or region", () => {
    expect(
      defaultCloudCreate({
        ...catalogFixture,
        sizes: [
          { id: "unknown", label: "Unknown", cpus: 2, memoryMiB: 4096, computeHourlyCents: null },
        ],
      }),
    ).toBeNull();
    expect(defaultCloudCreate({ ...catalogFixture, regions: [] })).toBeNull();
    expect(defaultCloudCreate({ ...catalogFixture, available: false })).toBeNull();
  });

  it("uses the included storage allowance and a valid project identifier", () => {
    const candidate = defaultCloudCreate(catalogFixture);
    expect(candidate?.draft.storageGiB).toBe(String(DEFAULT_CLOUD_STORAGE_GIB));
    expect(candidate?.draft.projectId).toMatch(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/);
    expect(candidate?.input.acknowledgeCloudExecution).toBe(true);
  });
});
