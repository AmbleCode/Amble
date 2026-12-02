import { createHash } from "node:crypto";
import { lstat, mkdir, open, readFile, realpath, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it, onTestFinished, vi } from "vitest";
import { z } from "zod";
import { getOrCreateServerId } from "../../../server/daemon-instance.js";
import { ManagerStore, managerDigest } from "../manager/index.js";
import { createReceivingHost, receivingReport, receivingResource } from "./fixtures.js";

interface SeedEnvironment {
  root: string;
  daemonHome: string;
  upstreamHome: string;
  env: Record<string, string>;
}

const SeedRequestSchema = z
  .object({
    version: z.literal(1),
    fixtures: z
      .array(
        z
          .object({
            mode: z.enum(["primary_pipe", "managed_tcp"]),
            root: z.string().min(1).max(4000),
            daemonHome: z.string().min(1).max(4000),
            seedReceipt: z.string().min(1).max(4000),
          })
          .strict(),
      )
      .length(2),
  })
  .strict();
const seedOutputDirectory = fileURLToPath(
  new URL("../../../../../../../output/manager-modes-20261012/knowledge-review/", import.meta.url),
);

async function assertOwnedSeedRoot(root: string, home: string): Promise<void> {
  const actualRoot = await realpath(root);
  if (
    path.dirname(actualRoot) !== (await realpath(os.tmpdir())) ||
    !path.basename(actualRoot).startsWith("amble-manager-background-") ||
    (await realpath(home)) !== path.join(actualRoot, ".amble")
  )
    throw new Error("Unexpected Manager background seed cleanup target");
}

async function createSeedEnvironment(): Promise<SeedEnvironment> {
  const environmentModuleUrl = new URL(
    "../../../../../../../scripts/lib/paseo-test-environment.mjs",
    import.meta.url,
  ).href;
  const environmentModule = (await import(environmentModuleUrl)) as {
    createPaseoTestEnvironment(
      prefix: string,
      options: { realCodex: false },
    ): Promise<SeedEnvironment>;
  };
  return environmentModule.createPaseoTestEnvironment("amble-manager-background-", {
    realCodex: false,
  });
}

async function requestedSeeds(filename: string) {
  const requestPath = await realpath(filename);
  const evidenceRoot = await realpath(path.dirname(seedOutputDirectory));
  const directory = path.dirname(requestPath);
  const relative = path.relative(evidenceRoot, directory);
  if (
    path.basename(requestPath) !== "seed-request.json" ||
    !/^(?:ui|knowledge-review)[\\/][^\\/]+$/.test(relative)
  )
    throw new Error("Unexpected Manager background seed request path");
  const handle = await open(requestPath, "r");
  const buffer = Buffer.alloc(16 * 1024 + 1);
  let size = 0;
  try {
    for (;;) {
      const read = await handle.read(buffer, size, buffer.length - size, size);
      size += read.bytesRead;
      if (size > 16 * 1024) throw new Error("Manager seed request exceeds its byte bound");
      if (!read.bytesRead) break;
    }
  } finally {
    await handle.close();
  }
  const request = SeedRequestSchema.parse(JSON.parse(buffer.subarray(0, size).toString("utf8")));
  for (const fixture of request.fixtures) {
    await assertOwnedSeedRoot(fixture.root, fixture.daemonHome);
    if (
      path.resolve(fixture.seedReceipt) !== path.join(directory, `${fixture.mode}-seed.json`) ||
      (await realpath(fixture.root)) !== path.resolve(fixture.root) ||
      (await realpath(fixture.daemonHome)) !== path.resolve(fixture.daemonHome)
    )
      throw new Error("Unexpected prepared Manager seed receipt target");
    const existing = await lstat(fixture.seedReceipt).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return undefined;
      throw error;
    });
    if (existing)
      throw new Error("Prepared seed already has a receipt; do not replay its approval");
  }
  for (const key of ["mode", "root", "daemonHome", "seedReceipt"] as const)
    if (new Set(request.fixtures.map((fixture) => fixture[key])).size !== 2)
      throw new Error("Prepared Manager seed targets must be distinct");
  return request.fixtures;
}

async function seedEnvironment(environment: SeedEnvironment, requestedReceipt?: string) {
  await assertOwnedSeedRoot(environment.root, environment.daemonHome);
  // The request owner retains its prepared homes even if seeding is partial or uncertain.
  let preserveOwnedRoot = !!requestedReceipt;
  const disposals: Array<() => Promise<void>> = [];
  onTestFinished(async () => {
    try {
      for (const dispose of disposals.toReversed()) await dispose();
    } finally {
      if (!preserveOwnedRoot) {
        await assertOwnedSeedRoot(environment.root, environment.daemonHome);
        await rm(environment.root, { recursive: true, force: true });
      }
    }
  });
  const configPath = path.join(environment.daemonHome, "config.json");
  const config = JSON.parse(await readFile(configPath, "utf8"));
  expect(config.agents.providers).toEqual(
    Object.fromEntries(
      ["claude", "codex", "copilot", "opencode", "pi", "omp"].map((id) => [id, { enabled: false }]),
    ),
  );
  const hostId = getOrCreateServerId(environment.daemonHome, { env: environment.env });
  const host = await createReceivingHost(
    environment.root,
    hostId,
    async () => {
      throw new Error("Stopped seed queue must never dispatch work");
    },
    (dispose) => disposals.push(dispose),
    () => {
      throw new Error("Stopped seed queue must never observe work");
    },
    async () => {
      throw new Error("Seed must never dispatch a native outcome");
    },
    { daemonHome: environment.daemonHome, localOwner: true, startQueue: false },
  );
  const nativeFailures: string[] = [];
  const handle = host.host.service.handle.bind(host.host.service);
  vi.spyOn(host.host.service, "handle").mockImplementation(async (...args) => {
    try {
      return await handle(...args);
    } catch (error) {
      nativeFailures.push(error instanceof Error ? (error.stack ?? String(error)) : String(error));
      throw error;
    }
  });
  const anchor = await host.createProjectManager();
  expect(anchor.owner).toBeUndefined();
  expect(anchor.workspaceId).toBe(host.workspaceId);
  expect((await host.projects.get(host.projectId))?.rootPath).toBe(host.projectRoot);
  expect((await host.workspaces.get(host.workspaceId))?.projectId).toBe(host.projectId);
  const resolved = await host.control({
    action: "resolve",
    scope: {
      kind: "project",
      projectId: host.projectId,
      workspaceId: host.workspaceId,
      agentId: anchor.id,
    },
  });
  const managerId = resolved.manager.id;
  expect(resolved.manager.agentId).toBe(anchor.id);
  const teams = await host.control({
    action: "saveTeam",
    managerId,
    team: {
      id: "background-seed-team",
      name: "Background report",
      purpose: "Retain a genuinely approved project report obligation",
      scope: { kind: "project", hostId, projectId: host.projectId },
      members: ["writer", "reviewer"].map((id) => ({
        id,
        role: id,
        purpose: "Saved report correctness",
        resource: receivingResource,
        placements: [],
      })),
    },
  });
  const team = teams.teams.find((item) => item.id === "background-seed-team");
  if (!team) throw new Error("Actual approved seed team is absent");
  const placement = { hostId, projectId: host.projectId, workspaceId: host.workspaceId };
  const proposed = await host.control({
    action: "propose",
    managerId,
    request: "Save the approved project report after returning to Amble",
    proposal: {
      title: "Background report",
      outcome: "The saved report contains both approved year values",
      projects: [{ ...placement, name: "Background report", hostName: hostId }],
      teamId: team.id,
      teamName: team.name,
      teamPurpose: team.purpose,
      sources: [],
      sourceEvidence: [],
      manifestRevision: 0,
      steps: [
        {
          ...placement,
          id: "write",
          specialistId: "writer",
          title: "Save report",
          objective: `Save report.txt containing these approved values:\n${receivingReport}`,
          resource: receivingResource,
          dependencyIds: [],
          dependencyFailure: "block",
          expectedOutputs: ["report.txt"],
          completionCriteria: ["Both actual approved year values"],
        },
      ],
      reviewer: {
        ...placement,
        specialistId: "reviewer",
        role: "Reviewer",
        resource: receivingResource,
        criteria: ["Saved values match the approved request"],
      },
      limits: { maxConcurrentWorkers: 2, runningSeconds: null, reportedCostUsd: null },
      output: { ...placement, path: "report.txt" },
    },
  });
  const task = proposed.tasks[0];
  if (!task || task.approved) throw new Error("Actual unapproved seed proposal is absent");
  await host
    .control({
      action: "approve",
      taskId: task.id,
      expectedRevision: task.revision,
      proposalRevision: task.proposal.revision,
      proposalDigest: task.proposal.digest,
    })
    .catch((error) => {
      throw new Error(`${String(error)}\n${nativeFailures.join("\n")}`, { cause: error });
    });
  const approved = host.host.store.getTask(task.id, "owner");
  if (!approved?.durablePrincipal || !approved.task.approved)
    throw new Error("Actual durable human seed approval is absent");
  expect(approved.durablePrincipal.principalId).toBeUndefined();
  expect(approved.durablePrincipal.principalKey).toBe("owner");
  expect(approved.task.approved.proposalDigest).toBe(task.proposal.digest);
  expect(host.host.store.listApprovedBackgroundTasks().map((item) => item.task.id)).toEqual([
    task.id,
  ]);
  expect(host.calls).toEqual([]);
  const queued = host.queue.store.list().flatMap((batch) => batch.tasks);
  expect(queued.length).toBeGreaterThan(0);
  expect(queued.every((item) => item.phase === "queued" && !item.messageId)).toBe(true);
  host.closeMain();
  await host.close();
  expect(host.calls).toEqual([]);
  const managerPath = path.join(environment.daemonHome, "agents", ".manager", "manager.v1.sqlite");
  const queuePath = path.join(
    environment.daemonHome,
    "agents",
    ".multitask",
    "task-queue.v1.sqlite",
  );
  const reopened = new ManagerStore(managerPath, hostId);
  const { TaskQueueStore } = await import("../../../server/agent/multitask-team/index.js");
  const reopenedQueue = new TaskQueueStore(queuePath);
  try {
    expect(reopened.listApprovedBackgroundTasks().map((item) => item.task.id)).toEqual([task.id]);
    expect(reopened.getTask(task.id, "owner")?.task.approved).toEqual(approved.task.approved);
    expect(reopenedQueue.list().flatMap((batch) => batch.tasks)).toEqual(queued);
  } finally {
    reopenedQueue.close();
    reopened.close();
  }
  expect(getOrCreateServerId(environment.daemonHome, { env: environment.env })).toBe(hostId);
  const files = [
    configPath,
    path.join(environment.daemonHome, "server-id"),
    managerPath,
    queuePath,
    path.join(environment.daemonHome, "agents", ".timeline", "canonical.v1.sqlite"),
    path.join(environment.daemonHome, "projects", "projects.json"),
    path.join(environment.daemonHome, "projects", "workspaces.json"),
  ];
  const fileDigests: Record<string, string> = {};
  for (const filename of files)
    fileDigests[path.relative(environment.daemonHome, filename)] = createHash("sha256")
      .update(await readFile(filename))
      .digest("hex");
  const receipt = {
    version: 1,
    kind: "manager-background-process-seed",
    createdAt: new Date().toISOString(),
    root: environment.root,
    home: environment.daemonHome,
    daemonHome: environment.daemonHome,
    hostId,
    projectId: host.projectId,
    workspaceId: host.workspaceId,
    managerId,
    agentId: anchor.id,
    taskId: task.id,
    taskRevision: approved.task.revision,
    proposalRevision: task.proposal.revision,
    proposalDigest: task.proposal.digest,
    approvalDigest: managerDigest(approved.task.approved),
    actor: { kind: "local-owner", authorityKey: approved.durablePrincipal.authorityKey },
    queueTaskIds: queued.map((item) => item.id),
    fileDigests,
    nativePromptCount: host.calls.length,
    acceptedScope:
      "Native stores/approval seed only; no daemon process, provider or Desktop quit acceptance",
  };
  await mkdir(seedOutputDirectory, { recursive: true });
  const receiptPath = path.join(seedOutputDirectory, `background-process-seed-${hostId}.json`);
  await writeFile(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, { flag: "wx" });
  const desktop = {
    version: 1,
    root: environment.root,
    daemonHome: environment.daemonHome,
    hostId,
    managerId,
    taskId: task.id,
    taskRevision: approved.task.revision,
    proposalRevision: task.proposal.revision,
    proposalDigest: task.proposal.digest,
  };
  const desktopReceipt =
    requestedReceipt ??
    path.join(seedOutputDirectory, `background-process-seed-desktop-${hostId}.json`);
  await writeFile(desktopReceipt, `${JSON.stringify(desktop, null, 2)}\n`, { flag: "wx" });
  preserveOwnedRoot = true;
  process.stdout.write(
    `${JSON.stringify({ seedReceipt: receiptPath, desktopReceipt, root: environment.root })}\n`,
  );
}

it("seeds actual Bootstrap storage with a local Owner approved project task and no native prompts", async () => {
  const requestPath = process.env.LYRE_MANAGER_BACKGROUND_SEED_REQUEST;
  if (!requestPath) {
    await seedEnvironment(await createSeedEnvironment());
    return;
  }
  const fixtures = await requestedSeeds(requestPath);
  for (const fixture of fixtures)
    await seedEnvironment(
      {
        root: fixture.root,
        daemonHome: fixture.daemonHome,
        upstreamHome: path.join(fixture.root, ".paseo"),
        env: {},
      },
      fixture.seedReceipt,
    );
});
