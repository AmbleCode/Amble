import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test, vi } from "vitest";
import { SharedQueuePersistence } from "./persistence.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

describe("SharedQueuePersistence", () => {
  test("preserves malformed state for recovery instead of overwriting it", () => {
    const root = createTempDirSync("queue-state-invalid-", { cleanup: "manual" });
    const path = join(root, "queue.json");
    const onError = vi.fn();
    try {
      writeFileSync(path, "{invalid", "utf8");
      const store = new SharedQueuePersistence(path, onError);
      expect(store.load()).toBeNull();
      const preserved = readdirSync(root).find((name) => name.startsWith("queue.json.invalid-"));
      expect(preserved).toBeDefined();
      expect(readFileSync(join(root, preserved!), "utf8")).toBe("{invalid");
      expect(onError).toHaveBeenCalledOnce();
      store.save({ revision: 0, sequence: 0, entries: [], retired: [], payloadKeys: [] });
      expect(store.load()).toEqual({
        revision: 0,
        sequence: 0,
        entries: [],
        retired: [],
        payloadKeys: [],
      });
    } finally {
      removeTempDirSync(root);
    }
  });
});
