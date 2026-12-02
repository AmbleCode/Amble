import { describe, expect, test, vi } from "vitest";
import type { FileGitStatusSubscriptionPayload } from "@getpaseo/protocol/file-git-status";
import { createFileGitStatusFeed, sharedFileGitStatusFeed, type FileGitStatusClient } from "./feed";

type Observation = ReturnType<FileGitStatusClient["observeCheckoutFileStatus"]>;
type Observer = Parameters<Observation["subscribe"]>[0];
type Snapshot = Parameters<Observer["snapshot"]>[0];

function payload(cwd = "/repo", revision = "one"): FileGitStatusSubscriptionPayload {
  return {
    cwd,
    revision,
    subscriptionId: "test",
    pathStyle: "posix",
    state: "ready",
    files: [{ path: "a.ts", indexStatus: "M", workingStatus: " ", conflicted: false }],
    omitted: 0,
    generatedAt: "2026-10-16T00:00:00Z",
  };
}

function snapshotPayload(
  value: FileGitStatusSubscriptionPayload,
  subscriptionId: string,
): Snapshot {
  return { ...value, subscriptionId, requestId: `request-${subscriptionId}` };
}

function fixture() {
  const observations: Array<{
    observers: Set<Observer>;
    release: ReturnType<typeof vi.fn>;
    id: string;
  }> = [];
  const client: FileGitStatusClient = {
    observeCheckoutFileStatus: vi.fn(() => {
      const observers = new Set<Observer>();
      const release = vi.fn(async () => {});
      const id = `source-${observations.length}`;
      observations.push({ observers, release, id });
      return {
        subscriptionId: id,
        ready: new Promise(() => {}),
        subscribe: (observer: Observer) => {
          observers.add(observer);
          return () => {
            observers.delete(observer);
          };
        },
        release,
      } as Observation;
    }),
  };
  const send = (index: number, value = payload(), update = false) => {
    const observation = observations[index]!;
    const snapshot = { ...value, subscriptionId: observation.id };
    for (const observer of observation.observers) {
      if (update) observer.update({ type: "checkout.file_status.update", payload: snapshot });
      else observer.snapshot(snapshotPayload(snapshot, observation.id));
    }
  };
  return { client, observations, send };
}

describe("Files status subscription lifetime", () => {
  test("starts only on demand and releases on the last subscriber", () => {
    const { client, observations, send } = fixture();
    const feed = createFileGitStatusFeed(client, "/repo");
    expect(client.observeCheckoutFileStatus).not.toHaveBeenCalled();
    const a = feed.subscribe(vi.fn());
    const b = feed.subscribe(vi.fn());
    send(0);
    expect(feed.getSnapshot()).toMatchObject({ phase: "ready", snapshot: { revision: "one" } });
    a();
    expect(observations[0]?.release).not.toHaveBeenCalled();
    b();
    expect(observations[0]?.release).toHaveBeenCalledTimes(1);
  });

  test("shares live scopes but keeps different workspace/epoch/client scopes isolated", () => {
    const { client, send } = fixture();
    const a = sharedFileGitStatusFeed(client, "host/workspace/epoch1", "/repo");
    const b = sharedFileGitStatusFeed(client, "host/workspace/epoch1", "/repo");
    const other = sharedFileGitStatusFeed(client, "host/other/epoch1", "/repo");
    const stops = [a.subscribe(vi.fn()), b.subscribe(vi.fn()), other.subscribe(vi.fn())];
    expect(client.observeCheckoutFileStatus).toHaveBeenCalledTimes(2);
    send(0);
    expect(a.getSnapshot()).toBe(b.getSnapshot());
    expect(other.getSnapshot().snapshot).toBeNull();
    stops.forEach((stop) => stop());
  });

  test("a hidden consumer rejoins a new visible consumer without duplicate RPCs", () => {
    const { client } = fixture();
    const hidden = sharedFileGitStatusFeed(client, "scope", "/repo");
    hidden.subscribe(vi.fn())();
    const visible = sharedFileGitStatusFeed(client, "scope", "/repo");
    const a = visible.subscribe(vi.fn());
    const b = hidden.subscribe(vi.fn());
    expect(client.observeCheckoutFileStatus).toHaveBeenCalledTimes(2);
    a();
    b();
  });

  test("rejects foreign cwd and foreign subscription updates", () => {
    const { client, observations, send } = fixture();
    const feed = createFileGitStatusFeed(client, "/repo");
    const stop = feed.subscribe(vi.fn());
    send(0);
    const observation = observations[0]!;
    for (const observer of observation.observers)
      observer.update({
        type: "checkout.file_status.update",
        payload: { ...payload("/repo", "foreign"), subscriptionId: "other" },
      });
    expect(feed.getSnapshot().snapshot?.revision).toBe("one");
    send(0, payload("/other"), true);
    expect(feed.getSnapshot().phase).toBe("unavailable");
    expect(feed.getSnapshot().snapshot?.cwd).toBe("/repo");
    stop();
  });

  test("retains same-scope stale data on failure but clears data on denial", () => {
    const { client, observations, send } = fixture();
    const feed = createFileGitStatusFeed(client, "/repo");
    const stop = feed.subscribe(vi.fn());
    send(0);
    send(
      0,
      { ...payload(), state: "unavailable", files: [], code: "FILE_GIT_STATUS_UNAVAILABLE" },
      true,
    );
    expect(feed.getSnapshot()).toMatchObject({
      phase: "unavailable",
      snapshot: { revision: "one" },
    });
    [...observations[0]!.observers].forEach((observer) =>
      observer.error?.({ code: "DEVELOPER_ACCESS_DENIED" }),
    );
    expect(feed.getSnapshot()).toEqual({ phase: "denied", snapshot: null });
    expect(observations[0]?.release).toHaveBeenCalledTimes(1);
    stop();
  });

  test("refresh retires callbacks from the prior subscription", () => {
    const { client, observations, send } = fixture();
    const feed = createFileGitStatusFeed(client, "/repo");
    const stop = feed.subscribe(vi.fn());
    send(0);
    const old = [...observations[0]!.observers][0]!;
    feed.refresh();
    old.snapshot(snapshotPayload(payload("/repo", "late"), "source-0"));
    expect(feed.getSnapshot().snapshot?.revision).toBe("one");
    send(1, payload("/repo", "fresh"));
    expect(feed.getSnapshot().snapshot?.revision).toBe("fresh");
    stop();
  });

  test("owned permission-ended clears visible metadata; foreign-ended cannot retire it", () => {
    const { client, observations, send } = fixture();
    const feed = createFileGitStatusFeed(client, "/repo");
    const stop = feed.subscribe(vi.fn());
    send(0);
    const observation = observations[0]!;
    const observer = [...observation.observers][0]!;
    observer.update({
      type: "checkout.file_status.ended",
      payload: {
        subscriptionId: "another-source",
        code: "PERMISSION_DENIED",
      },
    });
    expect(feed.getSnapshot()).toMatchObject({ phase: "ready", snapshot: { revision: "one" } });
    expect(observation.release).not.toHaveBeenCalled();
    observer.update({
      type: "checkout.file_status.ended",
      payload: {
        subscriptionId: observation.id,
        code: "PERMISSION_DENIED",
      },
    });
    expect(feed.getSnapshot()).toEqual({ phase: "denied", snapshot: null });
    expect(observation.release).toHaveBeenCalledTimes(1);
    observer.snapshot(snapshotPayload(payload("/repo", "late"), observation.id));
    expect(feed.getSnapshot()).toEqual({ phase: "denied", snapshot: null });
    stop();
  });
});
