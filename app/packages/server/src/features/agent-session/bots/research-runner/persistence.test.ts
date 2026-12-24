import { expect, it } from "vitest";
import { readFile, readdir, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { FileBotsResearchAdmissions } from "./index.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";
const runId = "11111111-1111-4111-8111-111111111111";
it("reserves once across service reconstruction and stores no query or result", async () => {
  const dir = await createTempDir("amble-research-admission-", { cleanup: "manual" });
  try {
    await new FileBotsResearchAdmissions(dir).reserve("owner", runId);
    await expect(new FileBotsResearchAdmissions(dir).reserve("owner", runId)).rejects.toThrow(
      "BOT_RESEARCH_RUN_ALREADY_USED",
    );
    const [owner] = await readdir(dir);
    const [file] = await readdir(path.join(dir, owner));
    expect(await readFile(path.join(dir, owner, file), "utf8")).toBe("1\n");
    expect(path.join(owner, file)).not.toContain("owner");
  } finally {
    await removeTempDir(dir);
  }
});
it("rejects malformed identity and non-directory/symlink metadata without resetting data", async () => {
  const dir = await createTempDir("amble-research-denial-", { cleanup: "manual" });
  try {
    const file = path.join(dir, "saved");
    await writeFile(file, "preserve");
    await expect(new FileBotsResearchAdmissions(file).reserve("owner", runId)).rejects.toThrow(
      "BOT_RESEARCH_UNAVAILABLE",
    );
    await expect(
      new FileBotsResearchAdmissions(dir).reserve("../owner", "../../../escape"),
    ).rejects.toThrow("BOT_RESEARCH_DENIED");
    const link = path.join(dir, "linked");
    await symlink(dir, link, "junction");
    await expect(new FileBotsResearchAdmissions(link).reserve("owner", runId)).rejects.toThrow(
      "BOT_RESEARCH_UNAVAILABLE",
    );
    expect(await readFile(file, "utf8")).toBe("preserve");
  } finally {
    await removeTempDir(dir);
  }
});
