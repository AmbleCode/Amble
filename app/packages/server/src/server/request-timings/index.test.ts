import { expect, it } from "vitest";
import {
  RequestTimings,
  tracksRequestPhases,
  observeRequestPhase,
  finishRequestTimings,
} from "./index.js";

it("records monotonic phase boundaries and aggregates repeated phases", () => {
  let clock = 0;
  const timings = new RequestTimings(() => clock);
  clock = 2;
  timings.mark("decode");
  clock = 6;
  timings.mark("auth");
  clock = 11;
  timings.mark("lookup");
  clock = 111;
  timings.mark("provider");
  clock = 211;
  timings.mark("provider");
  clock = 213;
  timings.mark("serialize");
  clock = 215;
  expect(timings.finish()).toEqual({
    decode: 2,
    auth: 4,
    lookup: 5,
    provider: 200,
    serialize: 2,
    delivery: 2,
  });
});

it("selects only the four approved request types", () => {
  for (const type of [
    "usage.list_reports.request",
    "list_commands_request",
    "send_agent_message_request",
    "daemon.get_status.request",
  ])
    expect(tracksRequestPhases(type)).toBe(true);
  expect(tracksRequestPhases("ping")).toBe(false);
  expect(tracksRequestPhases("agent.create.request")).toBe(false);
});

it("finalizes once and returns independent snapshots", () => {
  let clock = 0;
  const timing = new RequestTimings(() => clock);
  clock = 2;
  timing.mark("auth");
  clock = 5;
  const first = timing.finish();
  expect(first).toEqual({ auth: 2, delivery: 3 });
  clock = 50;
  timing.mark("provider");
  expect(timing.finish()).toEqual(first);
  first.auth = 100;
  expect(timing.finish()).toEqual({ auth: 2, delivery: 3 });
});

it("bounds instrumentation overhead with an injected clock and no asynchronous work", ({
  task,
}) => {
  const started = performance.now();
  let clock = 0;
  for (let index = 0; index < 50_000; index++) {
    const timings = new RequestTimings(() => clock++);
    observeRequestPhase(timings, "auth");
    observeRequestPhase(timings, "lookup");
    observeRequestPhase(timings, "provider");
    observeRequestPhase(timings, "serialize");
    timings.finish();
  }
  const elapsed = performance.now() - started;
  expect(elapsed).toBeLessThan(5000);
  Object.assign(task.meta, {
    phaseOverhead: { iterations: 50_000, elapsedMs: elapsed, limitMs: 5000 },
  });
});

it("isolates failed clocks, phase sinks and finalization", () => {
  const fail = () => {
    throw new Error("diagnostic failure");
  };
  const timings = new RequestTimings(fail);
  expect(() => timings.mark("provider")).not.toThrow();
  expect(timings.finish()).toEqual({});
  expect(() => observeRequestPhase(fail, "lookup")).not.toThrow();
  expect(() => observeRequestPhase({ mark: fail }, "provider")).not.toThrow();
  expect(finishRequestTimings({ finish: fail }, 10)).toEqual({});
});
