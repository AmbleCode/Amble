import { expect, test } from "vitest";
import type { AgentSession } from "../agent-sdk-types.js";
import { StartupCleanupOwner } from "./index.js";

const scope = {
  agentId: "agent",
  cwd: "/approved",
  workspaceId: "workspace",
  owner: { kind: "device" as const, principalId: "owner" },
};

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}

test("only exact host registration transfers a connected startup lease", () => {
  const owner = new StartupCleanupOwner(() => {});
  const context = owner.launch(scope);
  const lease = context.reserve("canonical-home/thread");
  const session = {} as AgentSession;
  lease.bind(session, async () => {});
  expect(() => context.reserve("canonical-home/thread")).toThrow("still owned");
  expect(() => owner.adopt(session, { ...scope, cwd: "/other" })).toThrow("still owned");
  expect(() =>
    owner.adopt(session, { ...scope, owner: { kind: "device", principalId: "other" } }),
  ).toThrow("still owned");
  owner.adopt(session, scope);
  expect(() => context.reserve("canonical-home/thread")).not.toThrow();
});

test("registry/client replacement cannot discard an old startup or late generation", async () => {
  const pending: Promise<void>[] = [];
  const owner = new StartupCleanupOwner((operation) => {
    pending.push(operation);
  });
  const old = owner.launch(scope).reserve("canonical-home/thread");
  const session = {} as AgentSession;
  const closure = deferred();
  old.bind(session, () => closure.promise);
  old.quarantine();
  const replacement = owner.launch(scope);
  expect(() => replacement.reserve("canonical-home/thread")).toThrow("still owned");
  expect(() => replacement.reserve("other-home/other-thread")).toThrow("still owned");
  expect(() =>
    owner.launch({ ...scope, agentId: "another" }).reserve("canonical-home/thread"),
  ).toThrow("still owned");
  closure.resolve();
  await Promise.all(pending);
  expect(() => owner.adopt(session, scope)).toThrow("still owned");
  expect(() => replacement.reserve("canonical-home/thread")).not.toThrow();
});

test("Stop before a pending spawn binds retains its lease until actual closure", async () => {
  const pending: Promise<void>[] = [];
  const owner = new StartupCleanupOwner((operation) => {
    pending.push(operation);
  });
  const lease = owner.launch(scope).reserve("canonical-home/thread");
  owner.cancel(scope.agentId);
  const closure = deferred();
  const session = {} as AgentSession;
  lease.bind(session, () => closure.promise);
  const replacement = owner.launch(scope);
  expect(() => replacement.reserve("canonical-home/thread")).toThrow("still owned");
  closure.resolve();
  await Promise.all(pending);
  expect(() => replacement.reserve("canonical-home/thread")).not.toThrow();
  expect(() => owner.adopt(session, scope)).toThrow("still owned");
});

test("shutdown starts owned cleanup and denies all later reservations", async () => {
  const pending: Promise<void>[] = [];
  const owner = new StartupCleanupOwner((operation) => {
    pending.push(operation);
  });
  const lease = owner.launch(scope).reserve("canonical-home/thread");
  const closure = deferred();
  lease.bind({} as AgentSession, () => closure.promise);
  owner.shutdown();
  expect(() => owner.launch(scope).reserve("canonical-home/thread")).toThrow("still owned");
  closure.resolve();
  await Promise.all(pending);
});
