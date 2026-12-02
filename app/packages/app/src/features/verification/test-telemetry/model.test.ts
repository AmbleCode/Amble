import { expect, test } from "vitest";
import {
  beginDiagnosticsObservation,
  createTestTelemetryModel,
  type TestReportSave,
} from "./model";
import { testClock } from "./testing";

test("manual validation, automatic outcomes and retained selections remain distinct", async () => {
  const clock = testClock();
  let exported = "";
  const model = createTestTelemetryModel(clock.environment, async (text) => {
    exported = text;
    return "browser";
  });
  const close = model.attach();
  model.recordManual();
  expect(model.getSnapshot().capture.records).toBe(0);
  model.start();
  model.recordManual();
  expect(model.getSnapshot().error).toBe("Choose a manual outcome.");
  model.selectFeature("DESK-01");
  model.selectCase("revocation");
  model.selectOutcome("blocked");
  model.recordManual();
  const finish = model.beginDiagnostics();
  clock.advance(40);
  finish("completed");
  expect(model.getSnapshot().capture).toMatchObject({ manual: 1, automatic: 1 });
  await model.exportReport();
  expect(model.getSnapshot().message).toContain("Download started");
  expect(model.getSnapshot().message).not.toContain("saved");
  const report = JSON.parse(exported);
  expect(report.observations[0]).toMatchObject({
    kind: "manual",
    feature: "DESK-01",
    case: "revocation",
    outcome: "blocked",
  });
  expect(report.observations[1]).toMatchObject({ kind: "diagnostics", outcome: "completed" });
  model.stop();
  expect(model.getSnapshot()).toMatchObject({
    feature: "DESK-01",
    case: "revocation",
    outcome: "blocked",
  });
  close();
  expect(clock.timers.size).toBe(0);
});

test("clear/start/dispose fence pending export, duplicate export and retired automatic callbacks", async () => {
  const clock = testClock();
  let finishSave: (value: "browser") => void = () => {};
  let isCurrent = () => true;
  let saves = 0;
  const save: TestReportSave = async (_text, active) => {
    saves++;
    isCurrent = active;
    return new Promise((resolve) => {
      finishSave = resolve;
    });
  };
  const model = createTestTelemetryModel(clock.environment, save);
  const close = model.attach();
  model.start();
  const old = model.observer();
  const pending = model.exportReport();
  await model.exportReport();
  expect(saves).toBe(1);
  model.clear();
  expect(isCurrent()).toBe(false);
  finishSave("browser");
  await pending;
  expect(model.getSnapshot()).toMatchObject({ exporting: false, message: "", error: "" });
  model.start();
  old({ kind: "navigation", feature: "NAV-01", destination: "library" });
  expect(model.getSnapshot().capture.records).toBe(0);
  close();
  expect(clock.timers.size).toBe(0);
  model.start();
  expect(model.getSnapshot().capture.status).toBe("disposed");
  const replayClose = model.attach();
  expect(model.getSnapshot().capture.status).toBe("off");
  expect(clock.timers.size).toBe(0);
  replayClose();
});

test("export failure preserves the report and exposes only a fixed actionable error", async () => {
  const clock = testClock();
  const model = createTestTelemetryModel(clock.environment, async () => {
    throw new Error("PRIVATE_PROMPT_TOKEN_PATH");
  });
  const close = model.attach();
  model.start();
  model.selectOutcome("fail");
  model.recordManual();
  await model.exportReport();
  expect(model.getSnapshot().error).toContain("TEST_TELEMETRY_EXPORT_FAILED");
  expect(model.getSnapshot().error).not.toContain("PRIVATE_");
  expect(model.getSnapshot().capture.manual).toBe(1);
  close();
});

test("observation callback failures preserve both original operation success and failure", async () => {
  const original = new Error("original failure");
  for (const observer of [
    () => {
      throw new Error("observer start");
    },
    () => () => {
      throw new Error("observer finish");
    },
  ]) {
    const productOperation = async (fail: boolean) => {
      const finish = beginDiagnosticsObservation(observer);
      try {
        if (fail) throw original;
        return "original result";
      } finally {
        finish(fail ? "failed" : "completed");
      }
    };
    await expect(productOperation(false)).resolves.toBe("original result");
    await expect(productOperation(true)).rejects.toBe(original);
  }
});
