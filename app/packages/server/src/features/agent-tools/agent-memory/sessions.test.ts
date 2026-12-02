import { expect, test } from "vitest";
import { AgentMemorySessions } from "./index.js";
import { memoryFixture } from "./memory.fixture.js";

test("session-start snapshot is frozen, bounded, digest-bound and isolated from returned-object edits", async () => {
  const h = memoryFixture();
  const sessions = new AgentMemorySessions(h.ports.memoryChanges!);
  const first = await sessions.startSession(h.access, "session1");
  h.f.memory.entries[0].text = "Changed mid-session";
  first.entries[0].text = "caller mutation";
  const current = await sessions.startSession(h.access, "session1");
  expect(current.entries[0].text).toBe("Run affected tests.");
  expect(current.digest).toBe(first.digest);
  expect(
    (
      await sessions.startSession(
        { ...h.access, scope: { projectId: "project", kind: "project" } },
        "session1",
      )
    ).digest,
  ).toBe(first.digest);
  await expect(sessions.recallSession(h.access, "session1", "f".repeat(64))).rejects.toThrow(
    "REVIEW_CHANGED",
  );
  expect((await sessions.startSession(h.access, "session2")).entries[0].text).toBe(
    "Changed mid-session",
  );
  await expect(
    sessions.recallSession({ ...h.access, agentId: "other" }, "session1"),
  ).rejects.toThrow("UNAVAILABLE");
  sessions.closeSession(h.access, "session1");
  await expect(sessions.recallSession(h.access, "session1")).rejects.toThrow("UNAVAILABLE");
});
test("snapshot enablement is explicit at start and cannot be granted mid-session", async () => {
  const h = memoryFixture();
  h.f.consent.sessionSnapshot = false;
  const sessions = new AgentMemorySessions(h.ports.memoryChanges!);
  await expect(sessions.startSession(h.access, "session")).rejects.toThrow("CONSENT_REQUIRED");
  h.f.consent.sessionSnapshot = true;
  await expect(sessions.startSession(h.access, "session")).rejects.toThrow("UNAVAILABLE");
});
test("Memory Off, consent/source revocation and entry removal retire snapshots immediately", async () => {
  for (const cause of ["off", "consent", "source", "remove"] as const) {
    const h = memoryFixture();
    const sessions = new AgentMemorySessions(h.ports.memoryChanges!);
    await sessions.startSession(h.access, "session");
    if (cause === "off") h.f.memoryEnabled = false;
    if (cause === "consent") h.f.consent.revision = "revoked";
    if (cause === "source") h.f.validEvidence = false;
    if (cause === "remove") h.f.memory.entries = [];
    await expect(sessions.recallSession(h.access, "session")).rejects.toThrow("AGENT_MEMORY_");
    h.f.memoryEnabled = true;
    h.f.consent.revision = "consent1";
    h.f.validEvidence = true;
    await expect(sessions.recallSession(h.access, "session")).rejects.toThrow("UNAVAILABLE");
  }
});
test("recall scans surface warnings without granting authority; scanner-await revocation denies output", async () => {
  const h = memoryFixture();
  h.f.scan = {
    severity: "block-recommended",
    findings: [{ kind: "injection", message: "Review instructions", index: 1, length: 2 }],
  };
  const sessions = new AgentMemorySessions(h.ports.memoryChanges!);
  const snapshot = await sessions.startSession(h.access, "session");
  expect(snapshot.scans[0].scan.severity).toBe("block-recommended");
  h.f.scanHook = () => {
    h.f.allowed = false;
  };
  await expect(sessions.recallSession(h.access, "session")).rejects.toThrow("DENIED");
});
test("large enabled memory reports truncated without cutting entries or expanding the 16000-char budget", async () => {
  const h = memoryFixture();
  h.f.memory.entries = Array.from({ length: 8 }, (_, i) => ({
    ...h.f.memory.entries[0],
    id: `entry${i}`,
    text: "x".repeat(4000),
  }));
  const snapshot = await new AgentMemorySessions(h.ports.memoryChanges!).startSession(
    h.access,
    "session",
  );
  expect(snapshot.truncated).toBe(true);
  expect(snapshot.entries).toHaveLength(3);
});
test("disposal during a pending snapshot cannot resurrect saved session content", async () => {
  const h = memoryFixture();
  const sessions = new AgentMemorySessions(h.ports.memoryChanges!);
  h.f.scanHook = () => sessions.dispose();
  await expect(sessions.startSession(h.access, "session")).rejects.toThrow("UNAVAILABLE");
  h.f.scanHook = undefined;
  await expect(sessions.startSession(h.access, "session")).rejects.toThrow("UNAVAILABLE");
});
test("host revocation events retire idle snapshots across Off/On transitions", async () => {
  const h = memoryFixture();
  const sessions = new AgentMemorySessions(h.ports.memoryChanges!);
  await sessions.startSession(h.access, "session");
  sessions.revokeScope(h.access.scope);
  await expect(sessions.startSession(h.access, "session")).rejects.toThrow("UNAVAILABLE");
  await sessions.startSession(h.access, "next-session");
  sessions.revokeAgent(h.access.agentId);
  await expect(sessions.recallSession(h.access, "next-session")).rejects.toThrow("UNAVAILABLE");
  h.f.scanHook = () => sessions.revokeAgent(h.access.agentId);
  await expect(sessions.startSession(h.access, "pending-session")).rejects.toThrow("UNAVAILABLE");
});
test("explicit manual decisions retain their own provenance without invented conversation IDs", async () => {
  const h = memoryFixture();
  h.f.memory.entries[0].evidence = [
    { kind: "manual-decision", projectId: "project", decisionId: "entry", revision: "source1" },
  ];
  const snapshot = await new AgentMemorySessions(h.ports.memoryChanges!).startSession(
    h.access,
    "session",
  );
  expect(snapshot.entries[0].evidence).toEqual(h.f.memory.entries[0].evidence);
  expect(snapshot.entries[0].evidence[0]).not.toHaveProperty("conversationId");
});
test("an agent with a live snapshot for one owner is not started for another owner", async () => {
  const h = memoryFixture();
  const sessions = new AgentMemorySessions(h.ports.memoryChanges!);
  await sessions.startSession(h.access, "session");
  const other = { ...h.access, ownerId: "someone-else" };
  await expect(sessions.startSession(other, "other-session")).rejects.toThrow(
    "AGENT_MEMORY_DENIED",
  );
  // The original holder is unaffected, and a retired holder releases the agent.
  expect((await sessions.recallSession(h.access, "session")).entries).toHaveLength(1);
  sessions.revokeAgent(h.access.agentId);
  expect((await sessions.startSession(other, "other-session")).entries).toHaveLength(1);
});
test("the same owner may hold the agent under several sessions", async () => {
  const h = memoryFixture();
  const sessions = new AgentMemorySessions(h.ports.memoryChanges!);
  await sessions.startSession(h.access, "one");
  await expect(sessions.startSession(h.access, "two")).resolves.toBeDefined();
});
