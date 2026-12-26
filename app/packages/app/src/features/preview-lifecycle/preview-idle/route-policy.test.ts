import { expect, test } from "vitest";
import {
  createPreviewIdleController,
  PREVIEW_IDLE_TIMEOUT_MS,
  PREVIEW_RELAY_IDLE_TIMEOUT_MS,
} from "./controller";
import { resolvePreviewInactivityPolicy, type PreviewInactivityPolicy } from "./route-policy";

test("configured durations and Never follow the retained route without inventing Relay proof", () => {
  const idleSettings = { localMinutes: 0, relayMinutes: 300 } as const;
  const initial = resolvePreviewInactivityPolicy({
    ownerIdentity: "viewer",
    establishedRoute: null,
    idleSettings,
  });
  expect(initial).toMatchObject({ confirmedRoute: null, timeoutMs: null });
  const relay = resolvePreviewInactivityPolicy(
    { ownerIdentity: "viewer", establishedRoute: "relay", idleSettings },
    initial,
  );
  expect(relay.timeoutMs).toBe(300 * 60_000);
  const reconnect = resolvePreviewInactivityPolicy(
    {
      ownerIdentity: "viewer",
      establishedRoute: null,
      idleSettings: { localMinutes: 5, relayMinutes: 10 },
    },
    relay,
  );
  expect(reconnect).toMatchObject({ confirmedRoute: "relay", timeoutMs: 10 * 60_000 });
});

/** A computer whose owner chose two hours for Local previews. */
const TWO_HOURS_LOCAL = { localMinutes: 120, relayMinutes: 30 } as const;

test("with nothing saved, only a confirmed Relay preview has an inactivity limit", () => {
  const observe = (establishedRoute: "local" | "relay" | null) =>
    resolvePreviewInactivityPolicy({ ownerIdentity: "viewer", establishedRoute }).timeoutMs;
  expect(observe("local")).toBeNull();
  expect(observe(null)).toBeNull();
  expect(observe("relay")).toBe(PREVIEW_RELAY_IDLE_TIMEOUT_MS);
});

function fixture() {
  let now = 0;
  let nextId = 0;
  let policy: PreviewInactivityPolicy | undefined;
  const tasks = new Map<number, { at: number; callback(): void }>();
  const closed: string[] = [];
  const controller = createPreviewIdleController({
    now: () => now,
    schedule(callback, delayMs) {
      const id = nextId++;
      tasks.set(id, { at: now + delayMs, callback });
      return () => {
        tasks.delete(id);
      };
    },
    close: (key) => {
      closed.push(key);
    },
  });
  return {
    controller,
    closed,
    tasks,
    observe(establishedRoute: "local" | "relay" | null, ownerIdentity = "viewer") {
      policy = resolvePreviewInactivityPolicy(
        { ownerIdentity, establishedRoute, idleSettings: TWO_HOURS_LOCAL },
        policy,
      );
      controller.sync(
        policy.timeoutMs === null
          ? []
          : [{ key: ownerIdentity, identity: ownerIdentity, timeoutMs: policy.timeoutMs }],
      );
      return policy;
    },
    advance(ms: number) {
      now += ms;
      for (const [id, task] of Array.from(tasks)) {
        if (task.at > now || !tasks.has(id)) continue;
        tasks.delete(id);
        task.callback();
      }
    },
  };
}

test.each(["local", "relay", null] as const)(
  "a %s preview closes once at its route-specific inactivity deadline",
  (route) => {
    const f = fixture();
    const timeout = route === "relay" ? 30 * 60_000 : 2 * 60 * 60_000;
    expect(f.observe(route).timeoutMs).toBe(timeout);
    f.advance(timeout - 1);
    expect(f.closed).toEqual([]);
    f.advance(1);
    expect(f.closed).toEqual(["viewer"]);
    f.controller.dispose();
  },
);

test("Local preview input resets only its inactivity deadline", () => {
  const f = fixture();
  f.observe("local");
  f.advance(PREVIEW_IDLE_TIMEOUT_MS - 1);
  f.controller.activity("viewer");
  f.advance(1);
  expect(f.closed).toEqual([]);
  f.advance(PREVIEW_IDLE_TIMEOUT_MS - 1);
  expect(f.closed).toEqual(["viewer"]);
  f.controller.dispose();
});

test("Relay to established Local extends the period from the original last interaction", () => {
  const f = fixture();
  f.observe("relay");
  f.advance(10 * 60_000);
  f.observe("local");
  f.advance(PREVIEW_IDLE_TIMEOUT_MS - 10 * 60_000 - 1);
  expect(f.closed).toEqual([]);
  f.advance(1);
  expect(f.closed).toEqual(["viewer"]);
  f.controller.dispose();
});

test("Local to Relay and repeated route metadata never extend the clock", () => {
  const f = fixture();
  f.observe("local");
  f.advance(10 * 60_000);
  f.observe("relay");
  f.advance(PREVIEW_RELAY_IDLE_TIMEOUT_MS - 10 * 60_000 - 1);
  f.observe("relay");
  expect(f.closed).toEqual([]);
  f.advance(1);
  expect(f.closed).toEqual(["viewer"]);
  f.controller.dispose();
});

test("unresolved reconnect retains the same viewer's original Relay deadline", () => {
  const f = fixture();
  f.observe("relay");
  f.advance(PREVIEW_RELAY_IDLE_TIMEOUT_MS / 2);
  expect(f.observe(null).confirmedRoute).toBe("relay");
  f.advance(PREVIEW_RELAY_IDLE_TIMEOUT_MS / 2);
  expect(f.closed).toEqual(["viewer"]);
  f.controller.dispose();
});

test("unknown first route does not claim Relay or inherit a retired viewer's route", () => {
  const f = fixture();
  expect(f.observe(null).confirmedRoute).toBeNull();
  f.observe("relay");
  expect(f.observe(null, "replacement").confirmedRoute).toBeNull();
  f.advance(2 * PREVIEW_IDLE_TIMEOUT_MS);
  expect(f.closed).toEqual(["replacement"]);
  f.controller.dispose();
});
