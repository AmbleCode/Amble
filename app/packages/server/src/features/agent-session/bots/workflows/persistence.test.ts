import { createHash } from "node:crypto";
import { readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { FileBotsWorkflowsPersistence } from "./persistence.js";
import type { BotsSlackRetirement } from "./contracts.js";
import { createTempDirSync, removeTempDirSync } from "../../../../test-utils/temp-dir.js";

const directories: string[] = [];
const record: BotsSlackRetirement = {
  kind: "agent",
  id: "retained-agent",
  connectionId: "connection",
  channelId: "CHAN",
  revision: 1,
};
function fixture() {
  const directory = createTempDirSync("amble-bot-workflows-", { cleanup: "manual" });
  directories.push(directory);
  return { directory, persistence: new FileBotsWorkflowsPersistence(directory) };
}
afterEach(() => {
  for (const directory of directories.splice(0)) removeTempDirSync(directory);
});

test("retirement survives active metadata replacement and cannot be changed or removed by save", async () => {
  const { directory, persistence } = fixture();
  await persistence.retire(record);
  await persistence.retire({ ...record });
  await persistence.save({ version: 1, bindings: [], enrollments: [], reservations: [] });
  const restored = new FileBotsWorkflowsPersistence(directory);
  expect(await restored.loadRetirement("agent", record.id)).toEqual(record);
  await expect(restored.retire({ ...record, revision: 2 })).rejects.toThrow(
    "BOT_WORKFLOWS_CONFLICT",
  );
  expect(await restored.loadRetirement("agent", record.id)).toEqual(record);
  expect(await restored.loadRetirement("creation", record.id)).toBeNull();
});

test("per-ID paths are hashed and corrupt retirement bytes fail closed", async () => {
  const { directory, persistence } = fixture();
  await persistence.retire({ ...record, id: "../retained-private-id" });
  const files = readdirSync(directory);
  expect(files).toHaveLength(1);
  expect(files[0]).toMatch(/^retired-[a-f0-9]{64}\.json$/);
  const file = path.join(directory, files[0]!);
  writeFileSync(file, "{incomplete");
  await expect(persistence.loadRetirement("agent", "../retained-private-id")).rejects.toThrow(
    "BOT_WORKFLOWS_UNAVAILABLE",
  );
  await expect(persistence.retire({ ...record, id: "../retained-private-id" })).rejects.toThrow(
    "BOT_WORKFLOWS_UNAVAILABLE",
  );
});

test("oversized retirement files and mismatched identities are refused", async () => {
  const { directory, persistence } = fixture();
  const digest = createHash("sha256")
    .update(JSON.stringify(["agent", record.id]))
    .digest("hex");
  const file = path.join(directory, `retired-${digest}.json`);
  writeFileSync(file, "x".repeat(4097));
  await expect(persistence.loadRetirement("agent", record.id)).rejects.toThrow(
    "BOT_WORKFLOWS_UNAVAILABLE",
  );
  writeFileSync(file, JSON.stringify({ ...record, id: "someone-else" }));
  await expect(persistence.loadRetirement("agent", record.id)).rejects.toThrow(
    "BOT_WORKFLOWS_UNAVAILABLE",
  );
});
