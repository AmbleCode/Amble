import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { AgentManager } from "../../../../server/agent/agent-manager.js";
import { AgentStorage } from "../../../../server/agent/agent-storage.js";
import {
  ScheduleService,
  type ScheduleServiceOptions,
} from "../../../../server/schedule/service.js";
import { createTestAgentClients } from "../../../../server/test-utils/fake-agent-client.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";

const INSTRUCTION = "Plan the week:\n1. Read the calendar\n2. Rank what is left";

async function run(verdict: "run" | "ordinary") {
  const home = await mkdtemp(join(tmpdir(), "amble-routine-checklist-"));
  const logger = createTestLogger();
  const agentStorage = new AgentStorage(join(home, "agents"), logger);
  const manager = new AgentManager({
    logger,
    clients: createTestAgentClients(),
    registry: agentStorage,
  });
  const agent = await manager.createAgent({ provider: "claude", cwd: home }, undefined, {
    workspaceId: undefined,
  });
  const stream = vi.spyOn(manager, "streamAgent");
  const service = new ScheduleService({
    paseoHome: home,
    logger,
    agentManager: manager,
    agentStorage,
    providerSnapshotManager: {},
  } as unknown as ScheduleServiceOptions);
  service.setSongAdmission(async () => verdict);
  onTestFinished(async () => {
    await service.stop();
    await agentStorage.flush();
    await rm(home, { recursive: true, force: true });
  });
  const schedule = await service.create({
    prompt: INSTRUCTION,
    cadence: { type: "every", everyMs: 60_000 },
    target: { type: "agent", agentId: agent.id },
  });
  await service.runOnce(schedule.id);
  const saved = await service.inspect(schedule.id);
  return { prompt: JSON.stringify(stream.mock.calls[0]?.[1]), saved };
}

test("a Bot's run of a list carries the checklist and names the parts left open", async () => {
  const { prompt, saved } = await run("run");
  expect(prompt).toContain("This routine has 2 parts.");
  expect(saved.runs[0]?.status).toBe("succeeded");
  expect(saved.runs[0]?.output).toContain("Checklist: 2 of 2 parts were not closed");
  expect(saved.prompt).toBe(INSTRUCTION);
});

test("an ordinary agent's schedule is left as written", async () => {
  const { prompt, saved } = await run("ordinary");
  expect(prompt).not.toContain("This routine has");
  expect(saved.runs[0]?.output ?? "").not.toContain("Checklist:");
});
