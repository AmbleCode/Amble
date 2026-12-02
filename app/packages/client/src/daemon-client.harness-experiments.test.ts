import { expect, test, vi } from "vitest";
import { DaemonClient } from "./daemon-client.js";
const snapshot = {
  projectId: "p",
  enabled: false,
  version: 1,
  supportedRuntimes: ["amble-ai", "remote-model"],
  lastReport: null,
};
function fixture(features?: {
  harnessExperiments?: boolean;
  harnessExperimentSelection?: boolean;
}) {
  const send = vi.fn(async () => ({ requestId: "r", snapshot }));
  const client = Object.assign(Object.create(DaemonClient.prototype) as DaemonClient, {
    getLastServerInfoMessage: () => (features === undefined ? null : { features }),
    sendCorrelatedSessionRequest: send,
  });
  return { client, send };
}
test.each([undefined, {}, { harnessExperiments: false }])(
  "old/unsupported peers receive no new calls: %j",
  async (features) => {
    const { client, send } = fixture(features);
    await expect(client.getHarnessExperiment("p")).rejects.toThrow(
      "HARNESS_EXPERIMENT_UNAVAILABLE",
    );
    await expect(client.setHarnessExperiment("p", { enabled: true })).rejects.toThrow(
      "HARNESS_EXPERIMENT_UNAVAILABLE",
    );
    expect(send).not.toHaveBeenCalled();
  },
);
test("typed project get/set, strict mutation and stale-project reply protection", async () => {
  const { client, send } = fixture({ harnessExperiments: true });
  expect(await client.getHarnessExperiment("p")).toEqual(snapshot);
  expect(send).toHaveBeenLastCalledWith(
    expect.objectContaining({
      message: { type: "harness_experiment_get_request", projectId: "p" },
      responseType: "harness_experiment_get_response",
    }),
  );
  await client.setHarnessExperiment("p", { enabled: true });
  expect(send).toHaveBeenLastCalledWith(
    expect.objectContaining({
      message: { type: "harness_experiment_set_request", projectId: "p", enabled: true },
    }),
  );
  await expect(
    client.setHarnessExperiment("p", { enabled: true, profile: "forged" } as never),
  ).rejects.toThrow();
  await expect(client.getHarnessExperiment("other")).rejects.toThrow(
    "HARNESS_EXPERIMENT_SCOPE_MISMATCH",
  );
  await expect(client.setHarnessExperiment("other", { enabled: false })).rejects.toThrow(
    "HARNESS_EXPERIMENT_SCOPE_MISMATCH",
  );
});

test("separate harness selection requires its own capability and never retries a legacy mutation", async () => {
  const old = fixture({ harnessExperiments: true });
  await expect(old.client.getHarnessExperimentSelection("p")).rejects.toThrow(
    "HARNESS_EXPERIMENT_UNAVAILABLE",
  );
  await expect(
    old.client.setHarnessExperimentSelection("p", { enabled: true, harness: "harness2" }),
  ).rejects.toThrow("HARNESS_EXPERIMENT_UNAVAILABLE");
  expect(old.send).not.toHaveBeenCalled();
  const { client, send } = fixture({ harnessExperiments: true, harnessExperimentSelection: true });
  const selected = {
    ...snapshot,
    version: 2,
    enabled: true,
    harness: "harness2",
    projectHarness: "harness2",
    projectOccupied: false,
  };
  send.mockResolvedValue({ requestId: "r", snapshot: selected });
  expect(await client.getHarnessExperimentSelection("p")).toEqual(selected);
  expect(send).toHaveBeenLastCalledWith(
    expect.objectContaining({
      message: { type: "harness_experiment_get_request", projectId: "p", selectionVersion: 2 },
    }),
  );
  await client.setHarnessExperimentSelection("p", { enabled: true, harness: "harness2" });
  expect(send).toHaveBeenLastCalledWith(
    expect.objectContaining({
      message: {
        type: "harness_experiment_set_request",
        projectId: "p",
        selectionVersion: 2,
        enabled: true,
        harness: "harness2",
      },
    }),
  );
  await expect(
    client.setHarnessExperimentSelection("p", { enabled: true, harness: "executable" } as never),
  ).rejects.toThrow();
  await expect(client.getHarnessExperimentSelection("other")).rejects.toThrow(
    "HARNESS_EXPERIMENT_SCOPE_MISMATCH",
  );
  await expect(
    client.setHarnessExperimentSelection("other", { enabled: false, harness: "harness2" }),
  ).rejects.toThrow("HARNESS_EXPERIMENT_SCOPE_MISMATCH");
  send.mockResolvedValue({ requestId: "r", snapshot });
  await expect(client.getHarnessExperimentSelection("p")).rejects.toThrow();
  send.mockRejectedValueOnce(new Error("HARNESS_EXPERIMENT_CONFLICT"));
  const before = send.mock.calls.length;
  await expect(
    client.setHarnessExperimentSelection("p", { enabled: true, harness: "harness2" }),
  ).rejects.toThrow("HARNESS_EXPERIMENT_CONFLICT");
  expect(send).toHaveBeenCalledTimes(before + 1);
});
