import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test, vi } from "vitest";
import { SharedQueuePersistence } from "./persistence.js";

describe("SharedQueuePersistence", () => {
  test("preserves malformed state for recovery instead of overwriting it", () => {
    const root = mkdtempSync(join(tmpdir(), "queue-state-invalid-"));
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
      rmSync(root, { recursive: true, force: true });
    }
  });
});
