import { promises as fs } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { AgentProfile } from "@getpaseo/protocol/agent-profile";
import type { MutableDaemonConfig } from "@getpaseo/protocol/messages";
import { createTempDir } from "../../../test-utils/temp-dir.js";
import { HostMemory } from "../../agent-tools/host-memory/index.js";
import { LibraryBackupService } from "./service.js";

let root: string;
const secret = "ghp_abcdefghijklmnopqrstuvwxyz0123456789";

async function computer(name: string, profiles: AgentProfile[] = []) {
  const home = path.join(root, name);
  const skills = {
    sourceDir: path.join(home, "bundled"),
    installDirs: ["agents", "claude", "gemini"].map((dir) => path.join(home, dir)),
    codexDir: path.join(home, "codex"),
  };
  await fs.mkdir(path.join(skills.sourceDir, "amble"), { recursive: true });
  const memory = new HostMemory(path.join(home, "memory"));
  let config = { agentProfiles: profiles } as MutableDaemonConfig;
  const service = new LibraryBackupService({
    memory,
    skills,
    config: {
      get: () => config,
      patch: async (patch) => (config = { ...config, ...patch(config) } as MutableDaemonConfig),
    },
  });
  return { home, memory, service, profiles: () => config.agentProfiles ?? [] };
}

async function put(file: string, content: string) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, content);
}

const add = (memory: HostMemory, content: string) =>
  memory.ownerWrite("memory", { action: "add", content });

const backup = (parts: Record<string, unknown>) =>
  JSON.stringify({
    format: "amble-backup",
    version: 1,
    createdAt: "2027-01-01T00:00:00.000Z",
    memory: { memory: [], user: [] },
    presets: [],
    skills: [],
    ...parts,
  });

beforeEach(async () => {
  root = await createTempDir("library-backup-", { cleanup: "test" });
});

describe("library backup", () => {
  it("carries memory, presets and own skills to another computer", async () => {
    const source = await computer("a", [
      {
        id: "p1",
        name: "Reviewer",
        provider: "claude",
        systemPrompt: "Review carefully.",
        options: { fast: true, baseUrl: "https://example.invalid" },
      },
    ]);
    await add(source.memory, "Uses pnpm.");
    await put(path.join(source.home, "claude/notes/SKILL.md"), "# Notes\r\n");
    await put(path.join(source.home, "claude/notes/refs/a.md"), "a");
    await put(path.join(source.home, "claude/amble/SKILL.md"), "# Bundled");
    await put(path.join(source.home, "claude/managed/SKILL.md"), "# Managed");
    await put(
      path.join(source.home, "claude/managed/.paseo-managed-files.json"),
      JSON.stringify({ version: 1, files: {} }),
    );
    const { content, skipped } = await source.service.export();
    expect(skipped).toEqual([]);
    expect(content).not.toContain("example.invalid");
    expect(JSON.parse(content).skills).toHaveLength(1);

    const target = await computer("b");
    const preview = await target.service.restore(content);
    expect(preview.map((item) => item.status)).toEqual(["new", "new", "new"]);
    expect(target.profiles()).toEqual([]);
    await expect(fs.stat(path.join(target.home, "claude"))).rejects.toThrow();

    const done = await target.service.restore(
      content,
      preview.map((item) => item.id),
    );
    expect(done.map((item) => item.status)).toEqual(["added", "added", "added"]);
    expect((await target.memory.state()).stores[0]?.entries).toEqual(["Uses pnpm."]);
    expect(target.profiles()[0]).toMatchObject({ id: "p1", options: { fast: true } });
    expect(await fs.readFile(path.join(target.home, "claude/notes/SKILL.md"), "utf8")).toBe(
      "# Notes\r\n",
    );
    expect(await fs.readdir(path.join(target.home, "claude"))).toEqual(["notes"]);
  });

  it("never replaces what is already there", async () => {
    const target = await computer("b", [{ id: "mine", name: "Reviewer", provider: "codex" }]);
    await put(path.join(target.home, "agents/notes/SKILL.md"), "mine");
    await add(target.memory, "Uses pnpm.");
    const content = backup({
      memory: { memory: ["Uses pnpm."], user: [] },
      presets: [{ id: "other", name: "reviewer", provider: "claude" }],
      skills: [{ root: "agents", name: "notes", files: [{ path: "SKILL.md", content: "theirs" }] }],
    });
    const done = await target.service.restore(content, ["memory:memory:0", "preset:0", "skill:0"]);
    expect(done.map((item) => item.status)).toEqual(["exists", "exists", "exists"]);
    expect(target.profiles()).toEqual([{ id: "mine", name: "Reviewer", provider: "codex" }]);
    expect(await fs.readFile(path.join(target.home, "agents/notes/SKILL.md"), "utf8")).toBe("mine");
  });

  it("leaves credentials out of the file and refuses them on the way in", async () => {
    const source = await computer("a", [
      { id: "p1", name: "Keyed", provider: "claude", systemPrompt: `token=${secret}` },
    ]);
    await put(path.join(source.home, "claude/keyed/SKILL.md"), `Use ${secret}`);
    await put(path.join(source.home, "claude/envfile/SKILL.md"), "ok");
    await put(path.join(source.home, "claude/envfile/.env"), "A=1");
    await put(path.join(source.home, "memory/MEMORY.md"), `api_key: ${secret}`);
    const { content, skipped } = await source.service.export();
    expect(content).not.toContain(secret);
    expect(skipped.map((item) => item.kind).sort()).toEqual(["memory", "preset", "skill", "skill"]);

    const target = await computer("b");
    const done = await target.service.restore(
      backup({
        memory: { memory: [`api_key: ${secret}`], user: [] },
        presets: [{ id: "x", name: "x", provider: "claude", notes: secret }],
      }),
      ["memory:memory:0", "preset:0"],
    );
    expect(done.map((item) => item.status)).toEqual(["blocked", "blocked"]);
    expect(JSON.stringify(done)).not.toContain(secret);
    expect(target.profiles()).toEqual([]);
  });

  it.each([
    ["../escape", "SKILL.md"],
    ["ok", "../escape.md"],
    ["ok", "/etc/escape"],
    ["ok", "a\\..\\escape"],
    ["ok", "C:/escape"],
    ["ok", "a/./b"],
    ["ok", "con.md"],
    ["amble", "SKILL.md"],
  ])("refuses the skill %s with file %s", async (name, file) => {
    const target = await computer("b");
    const files = [{ path: "SKILL.md", content: "x" }];
    if (file !== "SKILL.md") files.push({ path: file, content: "x" });
    const done = await target.service.restore(
      backup({ skills: [{ root: "claude", name, files }] }),
      ["skill:0"],
    );
    expect(done[0]?.status).toBe("blocked");
    await expect(fs.stat(path.join(target.home, "claude"))).rejects.toThrow();
    expect(await fs.readdir(root)).toEqual(["b"]);
  });

  it("refuses a file that is not a backup or is too large", async () => {
    const { service } = await computer("b");
    await expect(service.restore("{")).rejects.toThrow("not a backup");
    await expect(service.restore(backup({ version: 2 }))).rejects.toThrow("not a backup");
    await expect(service.restore(" ".repeat(4 * 1024 * 1024 + 1))).rejects.toThrow("too large");
  });
});
