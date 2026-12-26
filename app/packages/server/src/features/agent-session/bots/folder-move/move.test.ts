import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { StoredSchedule } from "@getpaseo/protocol/schedule/types";
import type { StoredAgentRecord } from "../../../../server/agent/agent-storage.js";
import type {
  PersistedProjectRecord,
  PersistedWorkspaceRecord,
} from "../../../../server/workspace-registry.js";
import { botWorkspaceName } from "../../../../server/session/workspace-provisioning/bot-directory.js";
import { builtInProviderOf, cannotResumeElsewhere } from "./host.js";
import { fileJournalStore } from "./journal.js";
import { Interrupted, MOVE_BACK_REQUEST, moveBotFolders, type MovePorts } from "./move.js";
import { placementDigest } from "./records.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const AGENT_ID = "11111111-1111-4111-8111-111111111111";
const NAME = botWorkspaceName("demo-bot");

let home: string;
let earlier: string;
let current: string;

beforeEach(async () => {
  home = await realpath(await createTempDir("bot-folder-move-", { cleanup: "manual" }));
  earlier = path.join(home, "bot", "Chords", NAME);
  current = path.join(home, "Bots", NAME);
  await mkdir(path.join(earlier, "notes"), { recursive: true });
  await writeFile(path.join(earlier, "notes", "today.md"), "what the Bot wrote\n");
  await writeFile(path.join(earlier, "plan.txt"), "plan\n");
});

afterEach(async () => {
  await removeTempDir(home);
});

interface World {
  ports: MovePorts;
  workspaces: PersistedWorkspaceRecord[];
  agents: StoredAgentRecord[];
  schedules: StoredSchedule[];
  responsibilities: Map<string, State>;
}

type State = ReturnType<typeof responsibilityState>;
const configCwd = (schedule: StoredSchedule) =>
  schedule.target.type === "new-agent" ? schedule.target.config.cwd : null;

function responsibilityState(executionPlacement: string) {
  return {
    version: 1,
    requestHighWater: 1,
    receipts: [],
    outbox: [],
    records: [
      {
        id: "responsibility",
        target: {
          dotId: "demo-bot",
          serverId: "host",
          workspaceId: "workspace",
          agentId: AGENT_ID,
        },
        provider: "claude",
        model: null,
        name: "Watch the inbox",
        objective: "Keep the inbox tidy",
        updateCriteria: "Anything new",
        sourceCeiling: [],
        revision: 1,
        status: "waiting",
        desiredState: "active",
        nextWakeAt: null,
        scheduleId: null,
        activeWake: null,
        progress: "",
        lastSuccessfulCoverage: null,
        lastReport: null,
        lastMeaningfulDigest: null,
        budget: { maxWakes: 5, expiresAt: "2027-01-01T00:00:00Z" },
        wakesUsed: 0,
        cleanup: "none",
        updatedAt: "2026-11-29T00:00:00Z",
        authority: {
          ownerId: "owner",
          principalId: "principal",
          kind: "durable_owner",
          target: {
            dotId: "demo-bot",
            serverId: "host",
            workspaceId: "workspace",
            agentId: AGENT_ID,
          },
          provider: "claude",
          model: null,
          executionPlacement,
          grantRevision: "grant",
        },
        pendingNextWakeAt: null,
        reportedWakeId: null,
        supersededScheduleId: null,
        supersededRunId: null,
      },
    ],
  };
}

function world(options: { provider?: string; lastStatus?: string; creator?: string } = {}): World {
  const project = {
    projectId: "bots",
    rootPath: path.join(home, "bot", "Chords"),
  } as PersistedProjectRecord;
  const workspaces = [
    { workspaceId: "workspace", projectId: "bots", cwd: earlier } as PersistedWorkspaceRecord,
  ];
  const agents = [
    {
      id: AGENT_ID,
      provider: options.provider ?? "claude",
      cwd: earlier,
      workspaceId: "workspace",
      lastStatus: options.lastStatus ?? "idle",
      persistence: {
        provider: options.provider ?? "claude",
        sessionId: "session",
        metadata: { cwd: earlier },
      },
    } as unknown as StoredAgentRecord,
  ];
  const schedules = [
    {
      id: "daily",
      target: { type: "new-agent", config: { cwd: path.join(earlier, "notes") } },
      runs: [],
    } as unknown as StoredSchedule,
    {
      id: "elsewhere",
      target: { type: "new-agent", config: { cwd: path.join(home, "my-project") } },
      runs: [],
    } as unknown as StoredSchedule,
  ];
  const digest = placementDigest({
    workspace: workspaces[0]!,
    project,
    record: agents[0]!,
    workspaceCwd: earlier,
    executionCwd: earlier,
  });
  const responsibilities = new Map<string, State>([
    [options.creator ?? "owner", responsibilityState(digest)],
  ]);
  const ports: MovePorts = {
    workspaces: {
      list: async () => workspaces.map((item) => ({ ...item })),
      upsert: async (record) => {
        workspaces.splice(
          workspaces.findIndex((item) => item.workspaceId === record.workspaceId),
          1,
          record,
        );
      },
    },
    projects: { get: async (id) => (id === "bots" ? project : null) },
    agents: {
      list: async () => agents.map((item) => ({ ...item })),
      upsert: async (record) => {
        agents.splice(
          agents.findIndex((item) => item.id === record.id),
          1,
          record,
        );
      },
    },
    schedules: {
      list: async () => schedules.map((item) => structuredClone(item)),
      update: async (id, change) => {
        const index = schedules.findIndex((item) => item.id === id);
        schedules[index] = change(schedules[index]!);
      },
    },
    responsibilities: {
      load: async (creator) => structuredClone(responsibilities.get(creator) ?? null),
      save: async (creator, state) => {
        responsibilities.set(creator, structuredClone(state) as unknown as State);
      },
    },
    cannotResume: async (record) => cannotResumeElsewhere(record),
    prepareResume: async () => {},
    busy: async () => null,
  };
  return { ports, workspaces, agents, schedules, responsibilities };
}

const run = (ports: MovePorts, extra: Partial<Parameters<typeof moveBotFolders>[0]> = {}) =>
  moveBotFolders({
    home,
    ports,
    journal: fileJournalStore(home),
    deadline: Date.now() + 60_000,
    freeBytes: async () => Number.MAX_SAFE_INTEGER,
    ...extra,
  });

const expectedDigest = (w: World, folder: string) =>
  placementDigest({
    workspace: { ...w.workspaces[0]!, cwd: folder },
    project: { projectId: "bots", rootPath: path.join(home, "bot", "Chords") } as never,
    record: w.agents[0]!,
    workspaceCwd: folder,
    executionCwd: folder,
  });

describe("moving Bot folders to <home>/Bots", () => {
  test("moves a Claude Bot, keeps the original and rebinds its records and approval", async () => {
    const w = world();
    const before = expectedDigest(w, earlier);

    expect(await run(w.ports)).toEqual([{ folder: NAME, state: "moved" }]);

    expect(await readFile(path.join(current, "notes", "today.md"), "utf8")).toBe(
      "what the Bot wrote\n",
    );
    expect(existsSync(path.join(earlier, "notes", "today.md"))).toBe(true);
    expect(existsSync(path.join(home, "Bots", ".amble-bots"))).toBe(true);
    expect(w.workspaces[0]!.cwd).toBe(current);
    expect(w.agents[0]!.cwd).toBe(current);
    expect(w.agents[0]!.persistence?.metadata?.cwd).toBe(current);
    expect(configCwd(w.schedules[0]!)).toBe(path.join(current, "notes"));
    expect(configCwd(w.schedules[1]!)).toBe(path.join(home, "my-project"));

    const authority = w.responsibilities.get("owner")!.records[0].authority;
    expect(authority.executionPlacement).toBe(expectedDigest(w, current));
    expect(authority.executionPlacement).not.toBe(before);
    const audit = (await readFile(path.join(home, "bot", "bot-folders", "audit.jsonl"), "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(audit).toEqual([
      expect.objectContaining({
        action: "responsibility_rebound",
        creator: "owner",
        responsibilityId: "responsibility",
        fromPlacement: before,
        toPlacement: authority.executionPlacement,
      }),
    ]);

    // A second start leaves a moved Bot alone.
    expect(await run(w.ports)).toEqual([]);
  });

  test("rebinds a responsibility a Bot created for itself", async () => {
    const w = world({ creator: `agent:${AGENT_ID}` });
    await run(w.ports);
    expect(
      w.responsibilities.get(`agent:${AGENT_ID}`)!.records[0].authority.executionPlacement,
    ).toBe(expectedDigest(w, current));
  });

  test("an approval that did not match the old folder is not made to match the new one", async () => {
    const w = world();
    w.responsibilities.get("owner")!.records[0].authority.executionPlacement = "a".repeat(64);
    await run(w.ports);
    expect(w.responsibilities.get("owner")!.records[0].authority.executionPlacement).toBe(
      "a".repeat(64),
    );
  });

  test("keeps a Bot whose agent software files conversations by folder", async () => {
    const w = world({ provider: "opencode" });
    const [outcome] = await run(w.ports);
    expect(outcome).toMatchObject({ state: "kept", reason: "agent_software" });
    expect(existsSync(current)).toBe(false);
    expect(w.agents[0]!.cwd).toBe(earlier);
    expect(w.workspaces[0]!.cwd).toBe(earlier);
  });

  test("keeps a Bot that was in the middle of work", async () => {
    const w = world({ lastStatus: "running" });
    const [outcome] = await run(w.ports);
    expect(outcome).toMatchObject({ state: "kept", reason: "unfinished_work" });
    expect(w.agents[0]!.cwd).toBe(earlier);
  });

  test("never uses a Bots folder that holds someone else's files", async () => {
    await mkdir(path.join(home, "Bots"), { recursive: true });
    await writeFile(path.join(home, "Bots", "my-notes.txt"), "mine\n");
    const w = world();
    const [outcome] = await run(w.ports);
    expect(outcome).toMatchObject({ state: "kept", reason: "bots_folder_in_use" });
    expect(existsSync(path.join(home, "Bots", ".amble-bots"))).toBe(false);
    expect(w.agents[0]!.cwd).toBe(earlier);
  });

  test("a start out of time keeps the Bot and the next start finishes the move", async () => {
    const w = world();
    const [outcome] = await run(w.ports, { deadline: Date.now() - 1 });
    expect(outcome).toMatchObject({ state: "kept", reason: "time_limit" });
    expect(w.agents[0]!.cwd).toBe(earlier);
    expect(await run(w.ports)).toEqual([{ folder: NAME, state: "moved" }]);
    expect(w.agents[0]!.cwd).toBe(current);
  });

  test("a start that ended mid-switch is taken back, then moved cleanly", async () => {
    const w = world();
    await expect(
      run(w.ports, {
        step: (name) => {
          if (name === "records") throw new Interrupted();
        },
      }),
    ).rejects.toBeInstanceOf(Interrupted);
    expect(existsSync(current)).toBe(true);

    expect(await run(w.ports)).toEqual([{ folder: NAME, state: "moved" }]);
    expect(w.agents[0]!.cwd).toBe(current);
    expect(w.workspaces[0]!.cwd).toBe(current);
    expect(await readFile(path.join(current, "plan.txt"), "utf8")).toBe("plan\n");
  });

  test("a move-back request returns the Bot to its earlier folder with what it wrote since", async () => {
    const w = world();
    await run(w.ports);
    await writeFile(path.join(current, "plan.txt"), "newer plan\n");
    await writeFile(path.join(home, "bot", "bot-folders", MOVE_BACK_REQUEST), "");

    expect(await run(w.ports)).toEqual([{ folder: NAME, state: "moved_back" }]);
    expect(w.agents[0]!.cwd).toBe(earlier);
    expect(await readFile(path.join(earlier, "plan.txt"), "utf8")).toBe("newer plan\n");
    expect(existsSync(path.join(home, "bot", "bot-folders", MOVE_BACK_REQUEST))).toBe(false);
    expect(w.responsibilities.get("owner")!.records[0].authority.executionPlacement).toBe(
      expectedDigest(w, earlier),
    );
  });
});

/** Every file of that name anywhere in the Amble folder, by content. Nothing may vanish. */
function contentsOf(file: string, directory = home): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return contentsOf(file, full);
    return entry.name === file ? [readFileSync(full, "utf8")] : [];
  });
}

const journalState = async () => (await fileJournalStore(home).load()).bots[NAME]!.state;
const requestPath = () => path.join(home, "bot", "bot-folders", MOVE_BACK_REQUEST);

/** A moved Bot that then removed one file and changed another, with a move-back asked for. */
async function movedThenAskedBack(): Promise<World> {
  const w = world();
  await run(w.ports);
  await rm(path.join(current, "notes", "today.md"));
  await writeFile(path.join(current, "plan.txt"), "newer plan\n");
  await writeFile(requestPath(), "");
  return w;
}

function expectOriginalKept() {
  expect(contentsOf("today.md")).toContain("what the Bot wrote\n");
  expect(contentsOf("plan.txt")).toContain("plan\n");
  expect(contentsOf("plan.txt")).toContain("newer plan\n");
}

describe("a move back that is cut off or fails", () => {
  test.each(["rename", "publish", "records", "finish"])(
    "ending the process before %s never loses the original",
    async (at) => {
      const w = await movedThenAskedBack();
      await run(w.ports, {
        step: (name) => {
          if (name === at) throw new Interrupted();
        },
      }).catch((error: unknown) => expect(error).toBeInstanceOf(Interrupted));
      expectOriginalKept();

      await run(w.ports);
      await run(w.ports);
      expectOriginalKept();
      expect(w.agents[0]!.cwd).toBe(earlier);
      expect(await readFile(path.join(earlier, "plan.txt"), "utf8")).toBe("newer plan\n");
    },
  );

  test.each(["rename", "publish", "records", "finish"])(
    "a failure at %s keeps the original under its own name",
    async (at) => {
      const w = await movedThenAskedBack();
      const [outcome] = await run(w.ports, {
        step: (name) => {
          if (name === at) throw new Error("EPERM: the folder is open elsewhere");
        },
      });
      expect(outcome).toMatchObject({ state: "moved", reason: "could_not_switch" });
      expectOriginalKept();
      expect(await readFile(path.join(earlier, "plan.txt"), "utf8")).toBe("plan\n");
      expect(existsSync(path.join(earlier, "notes", "today.md"))).toBe(true);
      expect(w.agents[0]!.cwd).toBe(current);

      expect(await run(w.ports)).toEqual([{ folder: NAME, state: "moved_back" }]);
      expectOriginalKept();
    },
  );
});

describe("a switch that fails", () => {
  test("stays marked as switching until it is taken back, then moves", async () => {
    const w = world();
    const load = w.ports.responsibilities.load;
    let broken = false;
    w.ports.responsibilities.load = async (creator) => {
      if (broken) throw new Error("BOT_RESPONSIBILITY_UNAVAILABLE");
      return load(creator);
    };
    const [outcome] = await run(w.ports, {
      step: (name) => {
        if (name === "records") broken = true;
      },
    });
    expect(outcome).toMatchObject({ state: "switching", reason: "could_not_switch" });
    expect(await journalState()).toBe("switching");

    // Still broken: nothing is given up on, and the host's other work goes on.
    expect((await run(w.ports))[0]).toMatchObject({ state: "switching" });

    broken = false;
    expect(await run(w.ports)).toEqual([{ folder: NAME, state: "moved" }]);
    expect(w.agents[0]!.cwd).toBe(current);
    expect(w.workspaces[0]!.cwd).toBe(current);
  });

  test("failing at every start does not leave another copy behind each time", async () => {
    const w = world();
    const failing = () =>
      run(w.ports, {
        step: (name) => {
          if (name === "records") throw new Error("ENOSPC: no space left on device");
        },
      });
    for (let start = 0; start < 3; start++)
      expect((await failing())[0]).toMatchObject({ state: "kept", reason: "could_not_switch" });
    expect(readdirSync(path.join(home, "Bots", ".moving"))).toEqual([NAME]);
    expect(w.agents[0]!.cwd).toBe(earlier);

    expect(await run(w.ports)).toEqual([{ folder: NAME, state: "moved" }]);
    expect(await readFile(path.join(current, "plan.txt"), "utf8")).toBe("plan\n");
  });

  test("a damaged approval store of this Bot keeps it before anything changes", async () => {
    const w = world();
    w.ports.responsibilities.load = async () => {
      throw new Error("BOT_RESPONSIBILITY_UNAVAILABLE");
    };
    const [outcome] = await run(w.ports);
    expect(outcome).toMatchObject({ state: "kept", reason: "could_not_switch" });
    expect(existsSync(current)).toBe(false);
  });

  test("another agent's damaged approval store does not hold this Bot back", async () => {
    const w = world();
    const other = "22222222-2222-4222-8222-222222222222";
    w.agents.push({
      id: other,
      provider: "claude",
      cwd: path.join(home, "my-project"),
      workspaceId: "other",
      lastStatus: "idle",
    } as unknown as StoredAgentRecord);
    const load = w.ports.responsibilities.load;
    w.ports.responsibilities.load = async (creator) => {
      if (creator === `agent:${other}`) throw new Error("BOT_RESPONSIBILITY_UNAVAILABLE");
      return load(creator);
    };
    expect(await run(w.ports)).toEqual([{ folder: NAME, state: "moved" }]);
  });
});

describe("which agent software can resume from the moved folder", () => {
  const record = (provider: string, persistence = true) =>
    ({
      provider,
      persistence: persistence ? { provider, sessionId: "s" } : undefined,
    }) as unknown as StoredAgentRecord;

  test("Claude Code and Codex, also through a profile that extends them", () => {
    expect(cannotResumeElsewhere(record("claude"))).toBeNull();
    expect(cannotResumeElsewhere(record("codex"))).toBeNull();
    const overrides = { "cli-account-x": { extends: "claude" } } as never;
    expect(builtInProviderOf("cli-account-x", overrides)).toBe("claude");
    expect(cannotResumeElsewhere(record("cli-account-x"), overrides)).toBeNull();
  });

  test("others keep their Bot unless no conversation was ever saved", () => {
    expect(cannotResumeElsewhere(record("opencode"))).toMatch(/opencode/);
    expect(cannotResumeElsewhere(record("gemini"))).toMatch(/gemini/);
    expect(cannotResumeElsewhere(record("opencode", false))).toBeNull();
  });
});
