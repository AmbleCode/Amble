import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, it } from "vitest";
import { createTestPaseoDaemon } from "../../../server/test-utils/paseo-daemon.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
import { asOutsideWork } from "./outside-work.js";
import { outsideSteeringFor } from "./outside-steering.js";
import { ambleGatesOff, ambleOffAtLaunch } from "./store.js";

// Through the daemon's own wiring: the draft once counted every agent as a Bot here.
it("reaches the owner's agent on a running host, until someone else steers it", async () => {
  const root = await createTempDir("amble-permissions-daemon-", { cleanup: "manual" });
  const cwd = await createTempDir("amble-permissions-work-", { cleanup: "manual" });
  await mkdir(path.join(root, ".paseo"), { recursive: true });
  await writeFile(path.join(root, ".paseo", "amble-permissions.json"), '{"on":false}');
  const host = await createTestPaseoDaemon({ paseoHomeRoot: root, cleanup: false });
  try {
    const { agentManager } = host.daemon;
    const agent = await agentManager.createAgent({ provider: "codex", cwd }, undefined, {
      workspaceId: undefined,
    });
    expect(await ambleGatesOff(agent.id)).toBe(true);
    for await (const _event of agentManager.streamAgent(agent.id, "hello", {
      clientMessageId: "channel-event-1",
    })) {
      // Only the turn's origin matters here.
    }
    expect(await ambleGatesOff(agent.id)).toBe(false);
  } finally {
    await host.close();
    await removeTempDir(root);
    await removeTempDir(cwd);
  }
});

it("marks an agent that somebody else's work creates", async () => {
  const root = await createTempDir("amble-permissions-made-", { cleanup: "manual" });
  const cwd = await createTempDir("amble-permissions-work-", { cleanup: "manual" });
  const host = await createTestPaseoDaemon({ paseoHomeRoot: root, cleanup: false });
  try {
    const { agentManager } = host.daemon;
    const create = () =>
      agentManager.createAgent({ provider: "codex", cwd }, undefined, { workspaceId: undefined });
    const own = await create();
    const detached = await asOutsideWork(create);
    expect(outsideSteeringFor(agentManager)?.has(own.id)).toBe(false);
    expect(outsideSteeringFor(agentManager)?.has(detached.id)).toBe(true);
    expect(await ambleGatesOff(detached.id)).toBe(false);
  } finally {
    await host.close();
    await removeTempDir(root);
    await removeTempDir(cwd);
  }
});

it("opens a session only for the owner's own chat, and closes it when that stops", async () => {
  const root = await createTempDir("amble-permissions-launch-", { cleanup: "manual" });
  const cwd = await createTempDir("amble-permissions-work-", { cleanup: "manual" });
  await mkdir(path.join(root, ".paseo"), { recursive: true });
  await writeFile(path.join(root, ".paseo", "amble-permissions.json"), '{"on":false}');
  const host = await createTestPaseoDaemon({ paseoHomeRoot: root, cleanup: false });
  try {
    const { agentManager } = host.daemon;
    const create = (options: Parameters<typeof agentManager.createAgent>[2]) =>
      agentManager.createAgent({ provider: "opencode", cwd }, undefined, options);
    // Somebody else's chat is closed from its first launch, before any message marks it.
    const theirs = await create({
      workspaceId: undefined,
      owner: { kind: "device", principalId: "somebody" },
    });
    expect(ambleOffAtLaunch(theirs.id)).toBe(false);
    const theirHelper = await create({
      workspaceId: undefined,
      labels: { "paseo.parent-agent-id": theirs.id },
    });
    expect(ambleOffAtLaunch(theirHelper.id)).toBe(false);

    const own = await create({ workspaceId: undefined });
    expect(ambleOffAtLaunch(own.id)).toBe(true);
    outsideSteeringFor(agentManager)?.mark(own.id);
    for await (const _event of agentManager.streamAgent(own.id, "hello")) {
      // The session is reopened before this turn.
    }
    expect(ambleOffAtLaunch(own.id)).toBe(false);
  } finally {
    await host.close();
    await removeTempDir(root);
    await removeTempDir(cwd);
  }
});
