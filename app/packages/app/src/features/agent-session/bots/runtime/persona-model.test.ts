import { expect, onTestFinished, test, vi } from "vitest";
import type { SongRuntimeResult } from "@getpaseo/protocol/song-runtime";
import { createBotsPersonaModel } from "./persona-model";
import {
  botsPersonaHostStatus,
  botsPersonaSnapshot,
  type BotsPersonaObservation,
} from "./persona-state";

const running: SongRuntimeResult = {
  paused: false,
  revision: 1,
  updatedAt: 1,
  durability: "confirmed",
  cleanup: [],
};
const host: BotsPersonaObservation = {
  hostId: "host",
  name: "Computer",
  scope: "epoch1",
  online: true,
  authorized: true,
  supported: true,
  agents: ["idle"],
  callActive: false,
};

test("idle requires explicit canonical metadata and a confirmed running host", () => {
  expect(botsPersonaHostStatus(host, running).state).toBe("idle");
  for (const agents of [[], ["unknown"], ["waiting"], ["failed"]] as const)
    expect(botsPersonaHostStatus({ ...host, agents }, running).state).toBe("unknown");
  expect(botsPersonaHostStatus(host, null).state).toBe("unknown");
  expect(botsPersonaHostStatus(host, { ...running, durability: "unconfirmed" }).state).toBe(
    "unknown",
  );
  expect(botsPersonaSnapshot([]).state).toBe("unknown");
});

test("canonical work, exact calls and durable pause have distinct persona states", () => {
  expect(botsPersonaHostStatus({ ...host, agents: ["working"] }, running).label).toBe("Working");
  expect(botsPersonaHostStatus({ ...host, callActive: true }, running).label).toBe("On a call");
  expect(botsPersonaHostStatus(host, { ...running, paused: true }).label).toBe("Paused");
  expect(
    botsPersonaHostStatus({ ...host, callActive: true }, { ...running, paused: true }).label,
  ).toContain("stopping");
  expect(
    botsPersonaHostStatus(host, { ...running, paused: true, durability: "unconfirmed" }).label,
  ).toContain("not saved");
});

test("offline, older, denied and partial computer states never collapse to idle", () => {
  expect(botsPersonaHostStatus({ ...host, online: false }, running).state).toBe("offline");
  expect(botsPersonaHostStatus({ ...host, supported: false }, running).state).toBe("unsupported");
  expect(botsPersonaHostStatus({ ...host, authorized: false }, running).state).toBe("unknown");
  const paused = botsPersonaHostStatus(host, { ...running, paused: true });
  const idle = botsPersonaHostStatus({ ...host, hostId: "other" }, running);
  expect(botsPersonaSnapshot([paused, idle]).label).toBe("Partly paused");
});

test("observation starts only when visible and leaves no timer or subscription behind", async () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const stop = vi.fn();
  const request = vi.fn(async () => running);
  const load = vi.fn(async () => {});
  const model = createBotsPersonaModel("dot", [{ hostId: "host", agentIds: ["agent"] }], {
    read: () => [host],
    request,
    load,
    subscribe: () => stop,
  });
  onTestFinished(() => model.dispose());
  expect(request).not.toHaveBeenCalled();
  model.setActive(true);
  await model.refresh();
  await Promise.resolve();
  expect(load).toHaveBeenCalledOnce();
  expect(model.getSnapshot().state).toBe("idle");
  model.setActive(false);
  expect(stop).toHaveBeenCalledOnce();
  const before = request.mock.calls.length;
  await vi.advanceTimersByTimeAsync(20_000);
  expect(request).toHaveBeenCalledTimes(before);
  expect(vi.getTimerCount()).toBe(0);
});

test("late old-connection status cannot change a new authorization scope", async () => {
  let observation = { ...host };
  let listener = () => {};
  let resolve!: (result: SongRuntimeResult) => void;
  const request = vi.fn(
    () =>
      new Promise<SongRuntimeResult>((done) => {
        resolve = done;
      }),
  );
  const model = createBotsPersonaModel("dot", [{ hostId: "host", agentIds: ["agent"] }], {
    read: () => [observation],
    request,
    subscribe: (next) => {
      listener = next;
      return () => {};
    },
  });
  onTestFinished(() => model.dispose());
  model.setActive(true);
  observation = { ...host, scope: "epoch2" };
  listener();
  resolve({ ...running, paused: true });
  await Promise.resolve();
  await Promise.resolve();
  expect(model.getSnapshot().state).toBe("unknown");
  expect(model.getSnapshot().label).toBe("Checking activity");
});

test("ineligible hosts never make a runtime request and failed reads remain unknown", async () => {
  const request = vi.fn(async () => {
    throw new Error("denied");
  });
  const model = createBotsPersonaModel("dot", [], {
    read: () => [
      { ...host, online: false },
      { ...host, hostId: "old", supported: false },
      { ...host, hostId: "denied", authorized: false },
    ],
    request,
    subscribe: () => () => {},
  });
  model.setActive(true);
  await model.refresh();
  expect(request).not.toHaveBeenCalled();
  model.dispose();
  const failed = createBotsPersonaModel("dot", [], {
    read: () => [host],
    request,
    subscribe: () => () => {},
  });
  onTestFinished(() => failed.dispose());
  failed.setActive(true);
  await Promise.resolve();
  await Promise.resolve();
  expect(failed.getSnapshot().label).toBe("Activity unavailable");
});
