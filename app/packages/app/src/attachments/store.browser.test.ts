import { afterEach, expect, test, vi } from "vitest";
import { createIndexedDbAttachmentStore } from "./web/indexeddb-attachment-store";
import { __setAttachmentStoreForTests, getAttachmentStore } from "./store";

vi.mock("@/desktop/host", () => ({ isElectronRuntime: () => false }));
vi.mock("@/constants/platform", () => ({ isWeb: true }));
vi.mock("./web/indexeddb-attachment-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./web/indexeddb-attachment-store")>();
  return {
    ...actual,
    createIndexedDbAttachmentStore: vi.fn(actual.createIndexedDbAttachmentStore),
  };
});

afterEach(() => {
  __setAttachmentStoreForTests(null);
  vi.mocked(createIndexedDbAttachmentStore).mockReset();
});

test("browser attachment initialization recovers from one failure without replacing the recovered store", async () => {
  const failure = new TypeError("Failed to fetch");
  const factory = vi.mocked(createIndexedDbAttachmentStore);
  factory.mockImplementationOnce(() => {
    throw failure;
  });

  await expect(getAttachmentStore()).rejects.toBe(failure);
  const recovered = await getAttachmentStore();
  expect(recovered.storageType).toBe("web-indexeddb");
  expect(await getAttachmentStore()).toBe(recovered);
  expect(factory).toHaveBeenCalledTimes(2);
});
