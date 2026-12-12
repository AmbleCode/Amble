// Writes the Amble test environment into an empty development home: example projects, Bots,
// chats and sample timelines. It goes through the daemon's own storage writers, so the files have
// exactly the shape the daemon reads. It writes records only: no provider, credential, model key
// or network is involved, and nothing seeded can start a run.
//
// The guarded launcher is `scripts/seed-test-env.mjs` in the app root. It resolves and checks the
// home, empties it and then runs this file.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { access, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import pino from "pino";
import { BOT_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/bot-creation";
import { BotsStateSchema } from "../../features/agent-session/bots/bot-sync/service.js";
import { FileBotsPersistence } from "../../features/agent-session/bots/bot-sync/persistence.js";
import { FileBotRunScheduleStore } from "../../features/agent-session/bots/bot-run-schedule/store.js";
import { FileBotsPagesPersistence } from "../../features/agent-session/bots/pages/persistence.js";
import { FileBotsKnowledgePersistence } from "../../features/agent-session/bots/knowledge/persistence.js";
import { BotsKnowledgeStateSchema } from "../../features/agent-session/bots/knowledge/contracts.js";
import { AgentStorage, type StoredAgentRecord } from "../agent/agent-storage.js";
import { createStoredAgentTimeline, timelineSchema } from "../agent/timeline/index.js";
import { openDaemonDatabase } from "../database/index.js";
import type { AgentTimelineItem } from "../agent/agent-sdk-types.js";
import { ScheduleStore } from "../schedule/store.js";
import { deriveProjectKey } from "../project-key.js";
import {
  createPersistedProjectRecord,
  createPersistedWorkspaceRecord,
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
} from "../workspace-registry.js";

/** A provider id no daemon registers, so the app shows these chats as unavailable to resume. */
const SAMPLE_PROVIDER = "amble-sample-offline";
/** Marks a project folder this seed created, so a rebuild never deletes a folder it does not own. */
const PROJECT_MARKER = ".amble-seed-project";

interface SampleProject {
  slug: string;
  name: string;
  files: Record<string, string>;
  /** Existing folder to use instead of creating one (the repo's own example). */
  existingPath?: string;
}

export interface SeedOptions {
  /** The development home to fill. It must already be empty or absent. */
  home: string;
  /** Where the throwaway example repositories are created. */
  projectsRoot: string;
  /** The repo's `examples` folder, used for the file-readers project when present. */
  examplesDir?: string;
  now?: Date;
}

export interface SeedSummary {
  projects: string[];
  bots: string[];
  botProjects: string[];
  agents: string[];
  schedules: string[];
}

const hex = (seed: string, length: number) =>
  createHash("sha256").update(`amble-seed:${seed}`).digest("hex").slice(0, length);
/** Stable ids, so rebuilding the same seed gives the same records. */
const guid = (seed: string) => {
  const h = hex(seed, 32);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

const SPACE_ID = "seed-space-reading-notes";
const SPACE = {
  id: SPACE_ID,
  name: "Reading notes",
  description: "A small shared Space for the sample Bots.",
};

const SAMPLE_PROJECTS: SampleProject[] = [
  {
    slug: "notes-cli",
    name: "Notes CLI",
    files: {
      "README.md":
        "# Notes CLI\n\nA tiny command-line note taker used as an Amble sample project.\n",
      "notes.js":
        "const notes = [];\nexport const add = (text) => notes.push(text);\nexport const list = () => [...notes];\n",
    },
  },
  {
    slug: "garden-site",
    name: "Garden Site",
    files: {
      "README.md": "# Garden Site\n\nA one-page site about a small garden. Sample project.\n",
      "index.html": "<!doctype html>\n<title>Garden</title>\n<h1>The garden</h1>\n",
    },
  },
  {
    slug: "budget-sheet",
    name: "Budget Sheet",
    files: {
      "README.md": "# Budget Sheet\n\nMonthly numbers in a CSV. Sample project.\n",
      "budget.csv": "month,income,spend\njan,3000,2400\nfeb,3000,2550\n",
    },
  },
];

const run = promisify(execFile);

async function git(cwd: string, args: string[]) {
  await run(
    "git",
    ["-c", "user.name=Amble Sample", "-c", "user.email=sample@example.invalid", ...args],
    { cwd },
  );
}

/** Creates (or recreates) one example repository. A folder that is not a seed folder is refused. */
async function createSampleRepository(root: string, project: SampleProject): Promise<string> {
  const dir = path.join(root, project.slug);
  if (await exists(dir)) {
    if (!(await exists(path.join(dir, PROJECT_MARKER))))
      throw new Error(`${dir} exists and was not created by the seed; leaving it alone.`);
    await rm(dir, { recursive: true, force: true });
  }
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, PROJECT_MARKER), "created by the Amble test seed\n");
  for (const [name, body] of Object.entries(project.files))
    await writeFile(path.join(dir, name), body);
  await git(dir, ["init", "-q", "-b", "main"]);
  await git(dir, ["add", "--", ...Object.keys(project.files)]);
  await git(dir, ["commit", "-q", "-m", "Start the sample project"]);
  return dir;
}

interface BotSeed {
  key: string;
  name: string;
  instructions: string;
  emoji: string;
  project: string; // sample project slug the Bot's chats work in
  chats: Array<{ title: string; turns: Array<[string, string]> }>;
}

const BOTS: BotSeed[] = [
  {
    key: "scout",
    name: "Scout",
    emoji: "🧭",
    instructions: "Look around a project and say what is in it. Keep answers short.",
    project: "notes-cli",
    chats: [
      {
        title: "What is in this project?",
        turns: [
          ["What is in this project?", "A small notes module and a README. Nothing else yet."],
        ],
      },
    ],
  },
  {
    key: "digest",
    name: "Daily Digest",
    emoji: "🗞️",
    instructions: "Each weekday morning, write a three-line summary of what changed.",
    project: "garden-site",
    chats: [
      {
        title: "Monday summary",
        turns: [
          ["Summarise last week.", "One page, one heading. No changes since the first commit."],
        ],
      },
    ],
  },
  {
    key: "librarian",
    name: "Librarian",
    emoji: "📚",
    instructions: "Keep track of how this person likes things written, and apply it.",
    project: "budget-sheet",
    chats: [
      {
        title: "Formatting preferences",
        turns: [
          [
            "I prefer short sentences.",
            "Noted. I will keep sentences short and put numbers first.",
          ],
        ],
      },
    ],
  },
  {
    key: "concierge",
    name: "Concierge",
    emoji: "🛎️",
    instructions: "Handle small errands, and ask before anything that changes files.",
    project: "notes-cli",
    chats: [
      {
        title: "Rename the notes file",
        turns: [["Rename notes.js to journal.js.", "I need your approval before I rename a file."]],
      },
    ],
  },
  {
    key: "nightowl",
    name: "Night Owl",
    emoji: "🦉",
    instructions: "Do slow background checks overnight and leave a report.",
    project: "garden-site",
    chats: [
      {
        title: "Overnight link check",
        turns: [
          [
            "Check every link tonight.",
            "I could not start: the model hit its usage limit. I will try again later.",
          ],
        ],
      },
    ],
  },
];

/** Ordinary chats. Their transcripts come from the provider, so only the chat record is seeded. */
const PLAIN_CHATS: Array<{ key: string; project: string; title: string }> = [
  { key: "plain-notes", project: "notes-cli", title: "Add a delete command" },
  { key: "plain-garden", project: "garden-site", title: "Make the heading larger" },
  { key: "plain-budget", project: "budget-sheet", title: "Total the spend column" },
];

function timelineFor(turns: Array<[string, string]>): AgentTimelineItem[] {
  return turns.flatMap(([user, assistant]) => [
    { type: "user_message" as const, text: user },
    { type: "assistant_message" as const, text: assistant },
  ]);
}

interface SeedContext {
  home: string;
  logger: pino.Logger;
  iso(minutesAgo: number): string;
  epoch(minutesAgo: number): number;
}
interface ProjectRoot {
  path: string;
  workspaceId: string;
}

async function exists(target: string) {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

async function seedProjects(
  context: SeedContext,
  options: SeedOptions,
): Promise<{ names: string[]; roots: Map<string, ProjectRoot> }> {
  const { home, logger, iso } = context;
  const roots = new Map<string, ProjectRoot>();
  const projectsRegistry = new FileBackedProjectRegistry(
    path.join(home, "projects", "projects.json"),
    logger,
  );
  const workspaces = new FileBackedWorkspaceRegistry(
    path.join(home, "projects", "workspaces.json"),
    logger,
  );
  await projectsRegistry.initialize();
  await workspaces.initialize();
  const projectList: SampleProject[] = [...SAMPLE_PROJECTS];
  if (options.examplesDir && (await exists(path.join(options.examplesDir, "file-readers")))) {
    projectList.push({
      slug: "file-readers",
      name: "File Readers",
      files: {},
      existingPath: path.join(options.examplesDir, "file-readers"),
    });
  }
  for (const project of projectList) {
    const dir =
      project.existingPath ?? (await createSampleRepository(options.projectsRoot, project));
    const projectId = `prj_${hex(`project:${project.slug}`, 16)}`;
    const workspaceId = `wks_${hex(`workspace:${project.slug}`, 16)}`;
    const isGit = !project.existingPath;
    roots.set(project.slug, { path: dir, workspaceId });
    await projectsRegistry.upsert(
      createPersistedProjectRecord({
        projectId,
        rootPath: dir,
        kind: isGit ? "git" : "non_git",
        displayName: project.name,
        projectKey: deriveProjectKey({
          rootPath: dir,
          remoteUrl: null,
          worktreeRoot: isGit ? dir : null,
          mainRepoRoot: isGit ? dir : null,
        }),
        createdAt: iso(600),
        updatedAt: iso(600),
      }),
    );
    await workspaces.upsert(
      createPersistedWorkspaceRecord({
        workspaceId,
        projectId,
        cwd: dir,
        kind: isGit ? "local_checkout" : "directory",
        displayName: isGit ? "main" : project.name,
        branch: isGit ? "main" : null,
        worktreeRoot: isGit ? dir : null,
        mainRepoRoot: isGit ? dir : null,
        createdAt: iso(600),
        updatedAt: iso(600),
      }),
    );
  }
  return { names: projectList.map((p) => p.name), roots };
}

interface AgentInput {
  id: string;
  project: string;
  title: string;
  minutesAgo: number;
  turns: Array<[string, string]>;
  labels?: Record<string, string>;
  attention?: "permission";
  lastError?: string;
}

function agentWriter(context: SeedContext, roots: Map<string, ProjectRoot>) {
  const { home, logger, iso } = context;
  const agentsDir = path.join(home, "agents");
  const storage = new AgentStorage(agentsDir, logger);
  // The daemon's own database, where it keeps every conversation's history.
  const database = openDaemonDatabase({
    path: path.join(home, "paseo.db"),
    modules: [timelineSchema],
    logger,
  });
  const timeline = createStoredAgentTimeline(database);
  const ids: string[] = [];
  const write = async (input: AgentInput) => {
    const target = roots.get(input.project)!;
    const attention = input.attention
      ? {
          requiresAttention: true,
          attentionReason: input.attention,
          attentionTimestamp: iso(input.minutesAgo),
        }
      : {};
    await storage.upsert({
      id: input.id,
      provider: SAMPLE_PROVIDER,
      cwd: target.path,
      workspaceId: target.workspaceId,
      createdAt: iso(input.minutesAgo + 5),
      updatedAt: iso(input.minutesAgo),
      lastActivityAt: iso(input.minutesAgo),
      lastUserMessageAt: iso(input.minutesAgo + 1),
      title: input.title,
      labels: input.labels ?? {},
      metadata: {},
      lastStatus: "closed",
      config: { modeId: null, model: null },
      ...attention,
      ...(input.lastError ? { lastError: input.lastError } : {}),
    } as StoredAgentRecord);
    let offset = input.turns.length * 2 + 1;
    await timeline.importHistory(
      { agentId: input.id },
      timelineFor(input.turns).map((item) => ({
        item,
        provider: SAMPLE_PROVIDER,
        timestamp: iso(input.minutesAgo + offset--),
      })),
    );
    ids.push(input.id);
  };
  return { write, ids, close: () => database.close() };
}

type Row = Record<string, unknown>;

/** A Bot's first chat is its own agent, carrying the descriptor the host reads to list Bots. */
function descriptorLabels(context: SeedContext, botId: string, bot: BotSeed) {
  return {
    [BOT_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
      version: 1,
      dotId: botId,
      name: bot.name,
      instructions: bot.instructions,
      createdAt: context.epoch(900),
    }),
  };
}

async function seedBotsAndChats(
  context: SeedContext,
  roots: Map<string, ProjectRoot>,
  agents: ReturnType<typeof agentWriter>,
) {
  const { epoch } = context;
  const botDocument = {
    version: 1 as const,
    bots: [] as Row[],
    spaces: [SPACE] as Row[],
    projects: [] as Row[],
    chats: [] as Row[],
  };
  const botIds = new Map<string, string>();
  let minutes = 20;
  for (const bot of BOTS) {
    const botId = guid(`bot:${bot.key}`);
    botIds.set(bot.key, botId);
    const spaced = bot.key === "librarian";
    botDocument.bots.push({
      id: botId,
      name: bot.name,
      instructions: bot.instructions,
      spaceId: spaced ? SPACE_ID : null,
      ...(spaced ? { authorizedSpaceIds: [SPACE_ID] } : {}),
      avatar: { emoji: bot.emoji },
    });
    for (const [index, chat] of bot.chats.entries()) {
      const agentId = index === 0 ? botId : guid(`bot-chat:${bot.key}:${index}`);
      await agents.write({
        id: agentId,
        project: bot.project,
        title: chat.title,
        minutesAgo: (minutes += 7),
        turns: chat.turns,
        labels: index === 0 ? descriptorLabels(context, botId, bot) : {},
        ...(bot.key === "concierge" ? { attention: "permission" as const } : {}),
        ...(bot.key === "nightowl"
          ? { lastError: "Usage limit reached. The provider will accept requests again later." }
          : {}),
      });
      botDocument.chats.push({
        draftId: guid(`draft:${bot.key}:${index}`),
        dotId: botId,
        pageId: null,
        title: chat.title,
        createdAt: epoch(minutes),
        serverId: null,
        workspaceId: roots.get(bot.project)!.workspaceId,
        agentId,
      });
    }
  }
  const group = (key: string, name: string, keys: string[]) =>
    botDocument.projects.push({
      id: guid(`bots-project:${key}`),
      name,
      spaceId: null,
      dotIds: keys.map((k) => botIds.get(k)!),
    });
  group("everyday", "Everyday helpers", ["scout", "digest", "librarian"]);
  group("attention", "Needs a look", ["concierge", "nightowl"]);
  for (const chat of PLAIN_CHATS) {
    await agents.write({
      id: guid(`chat:${chat.key}`),
      project: chat.project,
      title: chat.title,
      minutesAgo: (minutes += 11),
      turns: [],
    });
  }
  return { botDocument, botIds };
}

async function seedBotRecords(
  context: SeedContext,
  botDocument: unknown,
  botIds: Map<string, string>,
) {
  const { home, epoch } = context;
  const botsDir = path.join(home, "bot", "bots");
  await new FileBotsPersistence(botsDir).save(
    BotsStateSchema.parse({ generation: 1, document: botDocument }),
    () => {},
  );
  await new FileBotRunScheduleStore(botsDir).save(
    {
      [botIds.get("digest")!]: {
        runSchedule: { type: "cron", expression: "0 8 * * 1-5", timezone: "UTC" },
        updatedAt: epoch(60),
      },
      [botIds.get("nightowl")!]: { runSchedule: { type: "hourly" }, updatedAt: epoch(60) },
      [botIds.get("scout")!]: { runSchedule: { type: "off" }, updatedAt: epoch(60) },
      // Without a saved choice the host adds an hourly run for a Bot with memory.
      [botIds.get("librarian")!]: { runSchedule: { type: "off" }, updatedAt: epoch(60) },
    },
    () => {},
  );
}

interface ScheduleSeed {
  bot: string;
  name: string;
  prompt: string;
  cadence: Parameters<ScheduleStore["create"]>[0]["cadence"];
  status: "active" | "paused";
}

/** Paused, or set far ahead, so a daemon started on this home runs nothing. */
const SCHEDULES: ScheduleSeed[] = [
  {
    bot: "digest",
    name: "Weekday digest",
    prompt: "Write the morning summary.",
    cadence: { type: "at", at: "2099-01-01T00:00:00.000Z" },
    status: "active",
  },
  {
    bot: "digest",
    name: "Friday wrap-up",
    prompt: "Write the weekly wrap-up.",
    cadence: { type: "cron", expression: "0 17 * * 5", timezone: "UTC" },
    status: "paused",
  },
  {
    bot: "nightowl",
    name: "Overnight link check",
    prompt: "Check every link and leave a report.",
    cadence: { type: "every", everyMs: 3_600_000 },
    status: "paused",
  },
];

async function seedSchedules(context: SeedContext, botIds: Map<string, string>) {
  const { home, logger, iso } = context;
  const store = new ScheduleStore(path.join(home, "schedules"), logger);
  const names: string[] = [];
  for (const item of SCHEDULES) {
    const created = await store.create({
      name: item.name,
      prompt: item.prompt,
      cadence: item.cadence,
      target: { type: "agent", agentId: botIds.get(item.bot)! },
      status: item.status,
      createdAt: iso(120),
      updatedAt: iso(120),
      nextRunAt: item.status === "active" ? "2099-01-01T00:00:00.000Z" : null,
      lastRunAt: null,
      pausedAt: item.status === "paused" ? iso(30) : null,
      expiresAt: null,
      maxRuns: null,
      runs: [],
    });
    names.push(created.name ?? created.id);
  }
  return names;
}

const MEMORIES = [
  {
    id: "seed-memory-1",
    title: "Short sentences",
    text: "Prefers short sentences, numbers first.",
  },
  {
    id: "seed-memory-2",
    title: "Spelling",
    text: "Uses British spelling in anything written for others.",
  },
];

/**
 * Memory for the Librarian. The host only serves a Bot's memory while the Bot has a page binding to
 * an authorized Space, so the Space and its binding are written too.
 */
async function seedMemory(context: SeedContext, librarian: string) {
  const { home, epoch } = context;
  await new FileBotsPagesPersistence(path.join(home, "bot", "pages")).save("owner", {
    version: 1,
    spaces: [SPACE],
    pages: [],
    bindings: [
      {
        agentId: librarian,
        dotId: librarian,
        spaceIds: [SPACE_ID],
        defaultSpaceId: SPACE_ID,
        mode: "read",
        revision: 1,
      },
    ],
    reviews: [],
    receipts: [],
  });
  const origin = {
    agentId: librarian,
    dotId: librarian,
    bindingRevision: 1,
    pageBindingRevision: 1,
    enrollmentId: "seed-enrollment",
    createdAt: epoch(200),
    method: "explicit-save" as const,
  };
  const knowledge = BotsKnowledgeStateSchema.parse({
    version: 1,
    generation: 0,
    lastCleanup: null,
    bindings: [
      {
        agentId: librarian,
        dotId: librarian,
        revision: 1,
        pageBindingRevision: 1,
        policy: { research: false, memory: true, learning: true, skillDelivery: true },
        enrollment: {
          id: "seed-enrollment",
          enabled: true,
          createdAt: epoch(200),
          epoch: null,
          sequence: 0,
        },
      },
    ],
    captures: [],
    memories: MEMORIES.map((memory, index) => ({
      id: memory.id,
      title: memory.title,
      text: memory.text,
      revision: 1,
      enabled: true,
      deleted: false,
      origin,
      updatedAt: epoch(150 - index * 10),
    })),
    proposals: [],
  });
  await new FileBotsKnowledgePersistence(path.join(home, "bot", "knowledge")).save(
    "owner",
    knowledge,
  );
}

export async function seedTestEnvironment(options: SeedOptions): Promise<SeedSummary> {
  const { home, projectsRoot } = options;
  const now = options.now ?? new Date();
  const context: SeedContext = {
    home,
    logger: pino({ level: "silent" }),
    iso: (minutesAgo) => new Date(now.getTime() - minutesAgo * 60_000).toISOString(),
    epoch: (minutesAgo) => now.getTime() - minutesAgo * 60_000,
  };
  await mkdir(home, { recursive: true });
  await mkdir(projectsRoot, { recursive: true });
  const projects = await seedProjects(context, options);
  const agents = agentWriter(context, projects.roots);
  try {
    await agents.write.length; // the writer is ready once the storage has loaded
    const { botDocument, botIds } = await seedBotsAndChats(context, projects.roots, agents);
    await seedBotRecords(context, botDocument, botIds);
    const schedules = await seedSchedules(context, botIds);
    await seedMemory(context, botIds.get("librarian")!);
    return {
      projects: projects.names,
      bots: BOTS.map((b) => b.name),
      botProjects: botDocument.projects.map((p) => String(p.name)),
      agents: agents.ids,
      schedules,
    };
  } finally {
    agents.close();
  }
}

// Run as the writer step of `npm run dev:seed`.
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const [home, projectsRoot, examplesDir] = process.argv.slice(2);
  if (!home || !projectsRoot) {
    console.error("usage: seed-test-env.ts <home> <projectsRoot> [examplesDir]");
    process.exit(2);
  }
  const summary = await seedTestEnvironment({ home, projectsRoot, examplesDir });
  console.log(JSON.stringify(summary));
}
