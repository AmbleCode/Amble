import { promises as fs } from "node:fs";
import path from "node:path";
import { describe, expect, test, vi } from "vitest";
import { DaemonClient } from "../test-utils/daemon-client.js";
import { createTestPaseoDaemon } from "../test-utils/paseo-daemon.js";
import { createTempDir } from "../../test-utils/temp-dir.js";

/** Runs one daemon whose user home is `home`, so no real skill folder is ever read or written. */
async function onComputer<T>(home: string, run: (client: DaemonClient) => Promise<T>) {
  vi.stubEnv("HOME", home);
  vi.stubEnv("USERPROFILE", home);
  const daemon = await createTestPaseoDaemon();
  const client = new DaemonClient({ url: `ws://127.0.0.1:${daemon.port}/ws` });
  try {
    await client.connect();
    return await run(client);
  } finally {
    await client.close();
    await daemon.close();
    vi.unstubAllEnvs();
  }
}

const idOf = (item: { id: string }) => item.id;
const statuses = (items: ReadonlyArray<{ status: string }>) => items.map((item) => item.status);

describe("daemon E2E - backup and restore", () => {
  test("one computer's backup restores on another and replaces nothing", async () => {
    const source = await createTempDir("library-backup-source-");
    const target = await createTempDir("library-backup-target-");
    const skill = path.join(".claude", "skills", "release-notes");
    await fs.mkdir(path.join(source, skill, "references"), { recursive: true });
    await fs.writeFile(path.join(source, skill, "SKILL.md"), "# Release notes\n");
    await fs.writeFile(path.join(source, skill, "references", "style.md"), "Short.\n");

    const content = await onComputer(source, async (client) => {
      await client.applyAgentMemoryChange({
        kind: "write",
        target: "memory",
        operation: { action: "add", content: "Builds run one at a time." },
      });
      await client.patchDaemonConfig({
        agentProfiles: [{ id: "review", name: "Reviewer", provider: "claude" }],
      });
      const saved = await client.exportLibraryBackup();
      expect(saved.error).toBeNull();
      expect(saved.skipped).toEqual([]);
      return saved.content!;
    });

    await onComputer(target, async (client) => {
      const preview = await client.restoreLibraryBackup(content);
      expect(preview.error).toBeNull();
      expect(preview.items).toMatchObject([
        { kind: "memory", status: "new" },
        { kind: "preset", status: "new" },
        { kind: "skill", status: "new" },
      ]);
      const ids = preview.items.map(idOf);

      const done = await client.restoreLibraryBackup(content, ids);
      expect(statuses(done.items)).toEqual(["added", "added", "added"]);

      const memory = await client.getAgentMemory();
      expect(memory.state?.stores[0]?.entries).toEqual(["Builds run one at a time."]);
      const { config } = await client.getDaemonConfig();
      expect(config.agentProfiles).toMatchObject([{ id: "review", name: "Reviewer" }]);
      expect(await fs.readFile(path.join(target, skill, "references", "style.md"), "utf8")).toBe(
        "Short.\n",
      );

      const again = await client.restoreLibraryBackup(content, ids);
      expect(statuses(again.items)).toEqual(["exists", "exists", "exists"]);
      // The restored computer's own backup carries the same things.
      const copy = JSON.parse((await client.exportLibraryBackup()).content!);
      const original = JSON.parse(content);
      expect({ ...copy, createdAt: original.createdAt }).toEqual(original);
    });
  }, 120_000);
});
